import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, PixelRatio, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import {
  countedPlace,
  countedSteps,
  holdCounted,
  resolveIndex,
  resumedCount,
  stepRank,
  walkFor,
} from "@/components/onboarding/column";
import { dropCityTriedSince } from "@/components/onboarding/flow/CityChoice";
import { OnboardingFrame } from "@/components/onboarding/flow/OnboardingFrame";
import { OnboardingLoading } from "@/components/onboarding/flow/OnboardingLoading";
import { StepTransition } from "@/components/onboarding/flow/StepTransition";
import { STEP_COMPONENT } from "@/components/onboarding/flow/steps";
import {
  NEW_SESSION,
  type OnboardingSession,
  type StepPrimary,
  type StepProps,
} from "@/components/onboarding/flow/types";
import { useOnboardingColumn } from "@/components/onboarding/flow/useOnboardingColumn";
import { DaySimulator } from "@/components/today/DaySimulator";
import { SkyBackground } from "@/components/ui/sky-background";
import { useRTL } from "@/contexts/RTLContext";
import { DAY_RUN_KIND } from "@/constants/DayRun";
import {
  FRAME_MODE,
  ONBOARDING_HYDRATION_TIMEOUT_MS,
  ONBOARDING_LOADING_DELAY_MS,
  ONBOARDING_PATH,
  STEP_DIRECTION,
  STEP_LOCK_MS,
  type OnboardingPath,
  type OnboardingStepId,
  type StepDirection,
} from "@/constants/Onboarding";
import { nearestTextSize } from "@/constants/TextSize";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";
import { useHaptic } from "@/hooks/useHaptic";
import { useLayoutFocus } from "@/hooks/useLayoutFocus";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranReaderStore } from "@/stores/quranReader";
import { sidePadding } from "@/utils/safeArea";
import { waitForHydration } from "@/utils/storeHydration";
import { isLargeOsTextActive } from "@/utils/textSizeOffer";

/** Gives `step` the claim, or drops a claim that `step` holds. */
const claimFor =
  (step: OnboardingStepId, on: boolean) =>
  (held: OnboardingStepId | null): OnboardingStepId | null =>
    on ? step : held === step ? null : held;

/** Takes the phone's large text as the app's size, unless one was chosen. */
const seedTextSize = async () => {
  const { persist } = usePreferencesStore;
  await waitForHydration(persist, { timeoutMs: ONBOARDING_HYDRATION_TIMEOUT_MS });
  // A write over a store that has not loaded would save the defaults.
  if (!persist.hasHydrated()) return;
  const { textSizeOfferHandled, setTextSize } = usePreferencesStore.getState();
  if (isLargeOsTextActive() && !textSizeOfferHandled) {
    setTextSize(nearestTextSize(PixelRatio.getFontScale()));
  }
};

type Props = {
  /** The walk to draw: the first run, or the upgrade path. */
  path: OnboardingPath;
  /** The gate is fading it out: Android back passes through to the app. */
  leaving?: boolean;
};

/** One sky, one column of steps for the walk, one step id into it. */
export const OnboardingFlow = ({ path, leaving = false }: Props) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const upgrading = path === ONBOARDING_PATH.UPGRADE;
  const walk = walkFor(path);
  const { order } = walk;
  const saved = useAppStore((state) => state.onboardingStep);
  const setOnboardingStep = useAppStore((state) => state.setOnboardingStep);
  const setOnboardingCounted = useAppStore((state) => state.setOnboardingCounted);
  const setIsFirstRun = useAppStore((state) => state.setIsFirstRun);
  const setUpgradePath = useAppStore((state) => state.setUpgradePath);
  const counting = usePreferencesStore((state) => state.shareUsageStats);
  const seeUsageNote = useQuranReaderStore((state) => state.seeUsageNote);
  const haptic = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  // Read once: an exit's write must not draw the flow again while it fades.
  // The upgrade path opens at its start each time.
  const [start] = useState(() => (upgrading ? null : saved));
  const [session, setSession] = useState<OnboardingSession>(NEW_SESSION);
  const live = useOnboardingColumn(session, path);
  // The counted steps from the first one's opening; null before it.
  const [held, setHeld] = useState<readonly OnboardingStepId[] | null>(() =>
    upgrading ? null : resumedCount(walk, useAppStore.getState().onboardingCounted)
  );
  const column = live !== null && held !== null ? holdCounted(walk, live, held) : live;
  const showLoading = useDelayedFlag(column === null, ONBOARDING_LOADING_DELAY_MS);
  const [stepId, setStepId] = useState<OnboardingStepId | null>(start);
  const [advanceFrom, setAdvanceFrom] = useState<OnboardingStepId | null>(null);
  // The step last drawn, and every step drawn in this session.
  const [drawn, setDrawn] = useState<OnboardingStepId | null>(null);
  const [shownSteps, setShownSteps] = useState<ReadonlySet<OnboardingStepId>>(() => new Set());
  const [direction, setDirection] = useState<StepDirection>(STEP_DIRECTION.FORWARD);
  // The step a walk opens on is drawn in place; every later step moves in.
  const [moved, setMoved] = useState(false);
  // Keyed to the step that set them: no other step sees them.
  const [busyFor, setBusyFor] = useState<OnboardingStepId | null>(null);
  const [primaryHiddenFor, setPrimaryHiddenFor] = useState<OnboardingStepId | null>(null);
  const [backFor, setBackFor] = useState<OnboardingStepId | null>(null);
  const [primaryFor, setPrimaryFor] = useState<
    (Omit<StepPrimary, "onPress"> & { step: OnboardingStepId }) | null
  >(null);
  const primaryPress = useRef<(() => void) | null>(null);
  const backPress = useRef<(() => void) | null>(null);
  const { ref: headingRef, onLayout: onHeadingLayout, focus: focusHeading } = useLayoutFocus();
  const shown = useRef<OnboardingStepId | null>(null);
  const lockUntil = useRef(0);
  const ending = useRef(false);
  // The run's start; a city chosen after it was tried in this run.
  const startedAt = useRef(0);

  // Resolved in render against the step's own changes; this render draws it.
  let target = stepId;
  if (advanceFrom !== null && column !== null) {
    setAdvanceFrom(null);
    // Only the step on screen moves the user; a request from one left is stale.
    if (advanceFrom === stepId) {
      const at = column.indexOf(advanceFrom);
      // A step still shown moves one on; a removed one has resolved forward.
      const next = at >= 0 ? at + 1 : resolveIndex(order, column, advanceFrom);
      if (next < column.length) target = column[next];
    }
  }

  const index = column ? resolveIndex(order, column, target) : -1;
  const current = column?.[index];
  const busy = current !== undefined && busyFor === current;
  // The last step carries the line about counting; leaving from it marks it shown.
  const usageLineShown = counting && current !== undefined && current === column?.at(-1);
  // Cleared on a step change: a returning step uses the frame's until it asks.
  if (primaryHiddenFor !== null && primaryHiddenFor !== current) setPrimaryHiddenFor(null);
  if (backFor !== null && backFor !== current) setBackFor(null);
  const ownPrimary = primaryFor !== null && primaryFor.step === current ? primaryFor : null;
  const ownsBack = current !== undefined && backFor === current;

  // A phone's answer during a step would else drop it, or change the total.
  if (held === null && column !== null && current !== undefined && !walk.uncounted.has(current)) {
    setHeld(countedSteps(walk, column));
  }

  // Settles on the step drawn, so a removed id that returns cannot pull back.
  if (current !== undefined && stepId !== current) setStepId(current);

  // The motion follows the sign of the move in the fixed order.
  if (current !== undefined && current !== drawn) {
    setDrawn(current);
    if (drawn !== null) {
      setMoved(true);
      setDirection(
        stepRank(order, current) > stepRank(order, drawn)
          ? STEP_DIRECTION.FORWARD
          : STEP_DIRECTION.BACK
      );
    }
    if (!shownSteps.has(current)) setShownSteps(new Set(shownSteps).add(current));
  }

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  useEffect(() => {
    if (!upgrading) void seedTextSize();
  }, [upgrading]);

  // Saved with the step, so a reopened first run counts the same steps.
  useEffect(() => {
    if (!upgrading && held !== null) setOnboardingCounted(held);
  }, [upgrading, held, setOnboardingCounted]);

  const arrive = useEffectEvent(() => {
    if (current === undefined) return;
    // The upgrade path reopens at its start, so it saves no step.
    if (!upgrading && (saved === null || stepRank(order, current) > stepRank(order, saved))) {
      setOnboardingStep(current);
    }
    focusHeading();
    if (shown.current !== null) {
      void haptic();
      lockUntil.current = Date.now() + STEP_LOCK_MS;
    }
    shown.current = current;
  });
  useEffect(() => {
    arrive();
  }, [current]);

  const locked = () => Date.now() < lockUntil.current;
  /** Ends the walk: once, and not from a tap that lands during the lock. */
  const leave = () => {
    if (locked() || ending.current) return;
    ending.current = true;
    if (usageLineShown) seeUsageNote();
    if (upgrading) setUpgradePath(UPGRADE_PATH_STATE.DONE);
    else setIsFirstRun(false);
  };
  const advance = (from: OnboardingStepId) => {
    if (from === column?.at(-1)) leave();
    else setAdvanceFrom(from);
  };
  const back = () => {
    if (column === null || locked() || busy) return;
    // A step's sub-view takes back first: it returns to its parent view.
    if (ownsBack) {
      backPress.current?.();
      return;
    }
    if (index > 0) setStepId(column[index - 1]);
  };
  const skip = () => {
    if (current === undefined || locked() || busy) return;
    // Skip on a counted step opens Today; on an uncounted page it moves on.
    if (!walk.uncounted.has(current)) leave();
    else advance(current);
  };
  const primary = () => {
    if (current === undefined || locked() || busy) return;
    if (ownPrimary) primaryPress.current?.();
    else advance(current);
  };

  const onHardwareBack = useEffectEvent(() => {
    if (leaving || (!ownsBack && index <= 0)) return false;
    back();
    return true;
  });
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => onHardwareBack());
    return () => subscription.remove();
  }, []);

  // Both returns draw the same tree above the sky, so the sky mounts once.
  if (column === null || current === undefined) {
    return (
      <DaySimulator kind={DAY_RUN_KIND.PREVIEW}>
        <SkyBackground>{showLoading ? <OnboardingLoading /> : null}</SkyBackground>
      </DaySimulator>
    );
  }

  const place = countedPlace(walk, column, shownSteps, current);
  const progress = place ? t("onboarding.progress", place) : "";
  const uncountedUpgrade = upgrading && walk.uncounted.has(current);
  const barsMode = uncountedUpgrade ? FRAME_MODE.BRAND : FRAME_MODE.CHROME;
  const stepProps: StepProps = {
    onNext: () => advance(current),
    leaving,
    setBusy: (next) => setBusyFor(claimFor(current, next)),
    setPrimaryHidden: (hidden) => setPrimaryHiddenFor(claimFor(current, hidden)),
    setBack: (handler) => {
      if (handler) backPress.current = handler;
      setBackFor(claimFor(current, handler !== null));
    },
    dropTriedCity: () => dropCityTriedSince(startedAt.current),
    session,
    setSession: (patch) => setSession((prev) => ({ ...prev, ...patch })),
    setPrimary: (next) => {
      primaryPress.current = next?.onPress ?? null;
      setPrimaryFor((prev) => {
        if (next === null) return prev?.step === current ? null : prev;
        const { label, busy: working } = next;
        return prev?.step === current && prev.label === label && prev.busy === working
          ? prev
          : { step: current, label, busy: working };
      });
    },
    headingRef,
    onHeadingLayout,
    focusHeading,
    progress,
    path,
  };
  const Step = STEP_COMPONENT[current];

  return (
    <DaySimulator kind={DAY_RUN_KIND.PREVIEW}>
      <SkyBackground>
        {/* The sky runs to the window's sides; the steps keep clear of its insets. */}
        <View style={[{ flex: 1 }, sidePadding(insets, isRTL)]}>
          <OnboardingFrame
            mode={walk.bare.has(current) ? FRAME_MODE.BARE : barsMode}
            progress={progress}
            fraction={place ? place.current / place.total : 0}
            canGoBack={index > 0}
            busy={busy}
            showPrimary={primaryHiddenFor !== current}
            primaryBusy={ownPrimary?.busy}
            primaryLabel={ownPrimary?.label ?? t("onboarding.continue")}
            onPrimary={primary}
            onBack={back}
            onSkip={skip}
            footnote={usageLineShown ? t("onboarding.complete.usage") : undefined}>
            <StepTransition key={current} direction={direction} inPlace={!moved}>
              <Step {...stepProps} />
            </StepTransition>
          </OnboardingFrame>
        </View>
      </SkyBackground>
    </DaySimulator>
  );
};
