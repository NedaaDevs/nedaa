import { useEffect, useEffectEvent, useRef, useState, type ComponentProps } from "react";
import { BackHandler, PixelRatio } from "react-native";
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
import { DayRunPlayer, toggleAction } from "@/components/onboarding/flow/DayRunPlayer";
import { OnboardingFrame } from "@/components/onboarding/flow/OnboardingFrame";
import { OnboardingLoading } from "@/components/onboarding/flow/OnboardingLoading";
import { StepTransition } from "@/components/onboarding/flow/StepTransition";
import { STEP_COMPONENT } from "@/components/onboarding/flow/steps";
import {
  NEW_SESSION,
  resumedSession,
  type OnboardingSession,
  type StepPrimary,
  type StepProps,
} from "@/components/onboarding/flow/types";
import { useOnboardingColumn } from "@/components/onboarding/flow/useOnboardingColumn";
import { DaySimulator } from "@/components/today/DaySimulator";
import { SkyBackground } from "@/components/ui/sky-background";
import { DAY_RUN_KIND, DAY_RUN_STATUS } from "@/constants/DayRun";
import {
  FRAME_MODE,
  ONBOARDING_HYDRATION_TIMEOUT_MS,
  ONBOARDING_LOADING_DELAY_MS,
  ONBOARDING_PATH,
  ONBOARDING_STEP,
  STEP_DIRECTION,
  STEP_LOCK_MS,
  type OnboardingPath,
  type OnboardingStepId,
  type StepDirection,
} from "@/constants/Onboarding";
import { nearestTextSize } from "@/constants/TextSize";
import { UPGRADE_PATH_STATE, type UpgradePathState } from "@/constants/UpgradePath";
import { useDayRun } from "@/contexts/DayRunContext";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";
import { useHaptic } from "@/hooks/useHaptic";
import { useLayoutFocus } from "@/hooks/useLayoutFocus";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { waitForHydration } from "@/utils/storeHydration";
import { isLargeOsTextActive } from "@/utils/textSizeOffer";

/** Gives `step` the claim, or drops a claim that `step` holds. */
const claimFor =
  (step: OnboardingStepId, on: boolean) =>
  (held: OnboardingStepId | null): OnboardingStepId | null =>
    on ? step : held === step ? null : held;

/** A fetch that has stored the day; the flow passes it both ways. */
const isSettledFetch = (column: readonly OnboardingStepId[], at: number) =>
  column[at] === ONBOARDING_STEP.FETCH && column.includes(ONBOARDING_STEP.CALCULATION);

/** The frame; in a day run the player takes its bar and back closes the run. */
const RunFrame = (props: ComponentProps<typeof OnboardingFrame>) => {
  const run = useDayRun();
  if (!run || run.status === DAY_RUN_STATUS.IDLE) return <OnboardingFrame {...props} />;
  // Skip ends the run with no focus move: the next step takes focus.
  const skip = () => {
    run.end();
    props.onSkip();
  };
  return (
    <OnboardingFrame
      {...props}
      onBack={run.close}
      onSkip={skip}
      // Wherever reader focus is on the step, a magic tap works the toggle.
      onMagicTap={toggleAction(run)}
      bar={<DayRunPlayer />}
    />
  );
};

/** Where a reopened upgrade path starts; it records no step as passed. */
const upgradeStart = (state: UpgradePathState): OnboardingStepId | null =>
  state === UPGRADE_PATH_STATE.RESUMED ? ONBOARDING_STEP.APPEARANCE : null;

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
  const upgrading = path === ONBOARDING_PATH.UPGRADE;
  const walk = walkFor(path);
  const { order } = walk;
  // A first run with no text size step takes the phone's size instead.
  const seedsTextSize = !upgrading && !order.includes(ONBOARDING_STEP.TEXT_SIZE);
  const saved = useAppStore((state) => state.onboardingStep);
  const setOnboardingStep = useAppStore((state) => state.setOnboardingStep);
  const setOnboardingCounted = useAppStore((state) => state.setOnboardingCounted);
  const setIsFirstRun = useAppStore((state) => state.setIsFirstRun);
  const setUpgradePath = useAppStore((state) => state.setUpgradePath);
  const haptic = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  // Read once: an exit's write must not draw the flow again while it fades.
  const [start] = useState(() =>
    walk.resume(upgrading ? upgradeStart(useAppStore.getState().upgradePath) : saved)
  );
  const [session, setSession] = useState<OnboardingSession>(() =>
    upgrading ? NEW_SESSION : resumedSession(start)
  );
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
      const to = isSettledFetch(column, next) ? next + 1 : next;
      if (to < column.length) target = column[to];
    }
  }

  const index = column ? resolveIndex(order, column, target) : -1;
  const current = column?.[index];
  const busy = current !== undefined && busyFor === current;
  // Cleared on a step change: a returning step uses the frame's until it asks.
  if (primaryHiddenFor !== null && primaryHiddenFor !== current) setPrimaryHiddenFor(null);
  if (backFor !== null && backFor !== current) setBackFor(null);
  const ownPrimary = primaryFor !== null && primaryFor.step === current ? primaryFor : null;
  const ownsBack = current !== undefined && backFor === current;

  // A phone's answer during a step would else drop it, or change the total.
  if (
    walk.keepsCount &&
    held === null &&
    column !== null &&
    current !== undefined &&
    !walk.uncounted.has(current)
  ) {
    setHeld(countedSteps(walk, column));
  }

  // Settles on the step drawn, so a removed id that returns cannot pull back.
  if (current !== undefined && stepId !== current) setStepId(current);

  // The motion follows the sign of the move in the fixed order.
  if (current !== undefined && current !== drawn) {
    setDrawn(current);
    if (drawn !== null) {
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
    if (seedsTextSize) void seedTextSize();
  }, [seedsTextSize]);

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
      // Completion plays its own success haptic in place of the step tap.
      if (current !== walk.completion) void haptic();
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
    if (index <= 0) return;
    // A fetch behind the user has run; going back never runs it again.
    const to = column[index - 1] === ONBOARDING_STEP.FETCH ? index - 2 : index - 1;
    if (to >= 0) setStepId(column[to]);
  };
  const skip = () => {
    if (current === undefined || locked() || busy) return;
    if (walk.skipLeaves && !walk.uncounted.has(current)) leave();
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

  const place = countedPlace(order, column, shownSteps, current, walk.uncounted);
  const progress = place ? t("onboarding.progress", place) : "";
  const uncountedUpgrade = upgrading && walk.uncounted.has(current);
  const barsMode = uncountedUpgrade ? FRAME_MODE.BRAND : FRAME_MODE.CHROME;
  const stepProps: StepProps = {
    onNext: () => advance(current),
    onSkip: skip,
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
        <RunFrame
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
          onSkip={skip}>
          <StepTransition key={current} direction={direction}>
            <Step {...stepProps} />
          </StepTransition>
        </RunFrame>
      </SkyBackground>
    </DaySimulator>
  );
};
