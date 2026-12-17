import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ellipsis } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { SpokenStatus } from "@/components/ui/live-region";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { UmrahAudienceSheet } from "@/components/umrah/UmrahAudienceSheet";
import { UmrahCounter } from "@/components/umrah/UmrahCounter";
import { UmrahFinishedEarlierSheet } from "@/components/umrah/UmrahFinishedEarlierSheet";
import { UmrahGuideMenu } from "@/components/umrah/UmrahGuideMenu";
import { UmrahRiteDone } from "@/components/umrah/UmrahRiteDone";
import { UmrahRiteList } from "@/components/umrah/UmrahRiteList";
import { UmrahRiteStrip } from "@/components/umrah/UmrahRiteStrip";
import { UmrahStartOverSheet } from "@/components/umrah/UmrahStartOverSheet";
import { UmrahStepBody } from "@/components/umrah/UmrahStepBody";
import { UmrahStepFooter } from "@/components/umrah/UmrahStepFooter";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { PANES } from "@/constants/Panes";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { UMRAH_LAPS, UMRAH_STAGES } from "@/constants/UmrahGuide";
import { UMRAH_RESUME, UMRAH_STAGE, type Gender } from "@/enums/umrah";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useHaptic } from "@/hooks/useHaptic";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { useScreenReader } from "@/hooks/useScreenReader";
import { useClockOverride } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { ActiveProgress, Stage, SubStep } from "@/types/umrah";
import { focusOn } from "@/utils/accessibilityFocus";
import { localizeDigits } from "@/utils/digits";
import { audienceValueKey } from "@/utils/umrahAudience";
import { lapsCounted } from "@/utils/umrahLaps";
import { finishedRiteOf, umrahResumeOf, type FinishedRite } from "@/utils/umrahResume";
import { umrahStepTitle } from "@/utils/umrahStepTitle";
import { isTimedRite, tooLongRite } from "@/utils/umrahTime";

/** Which sheet is open over the step, if any. */
const SHEET = {
  NONE: "none",
  MENU: "menu",
  AUDIENCE: "audience",
  START_OVER: "startOver",
} as const;
type Sheet = (typeof SHEET)[keyof typeof SHEET];

/** A finished rite with one after it: the screen shows the way into it. */
const hasNext = (finished: FinishedRite | null): finished is FinishedRite & { next: Stage } =>
  finished?.next != null;

/** The Next button's words: what it starts, finishes or moves on to. */
const nextLabelKey = (stageIndex: number, stepIndex: number, progress: ActiveProgress) => {
  const stage = UMRAH_STAGES[stageIndex];
  const step = stage.steps[stepIndex];
  const coming = stage.steps[stepIndex + 1];
  const nextStage = UMRAH_STAGES[stageIndex + 1];
  if (coming?.counts && lapsCounted(progress, coming.counts) < UMRAH_LAPS) {
    const key = stage.id === UMRAH_STAGE.SAI ? "umrah.step.startLap" : "umrah.step.startRound";
    return { key, params: { number: lapsCounted(progress, coming.counts) + 1 } };
  }
  if (coming) return { key: "umrah.step.next" };
  if (!nextStage) return { key: "umrah.completeUmrah" };
  if (step.checklistItems) return { key: "umrah.step.continueTo", name: nextStage.titleKey };
  if (isTimedRite(stage.id)) return { key: "umrah.step.finishRite", name: stage.titleKey };
  return { key: "umrah.nextStage", name: nextStage.titleKey };
};

/** The items of a step's checklist still unticked. */
const itemsLeft = (step: SubStep, checked: Record<string, boolean>) =>
  (step.checklistItems ?? []).filter((item) => !checked[item]).length;

/** One step of the Umrah under way: its rite, its text, and the way on. */
const UmrahStepScreen = () => {
  const insets = useSafeAreaInsets();
  const paired = usePaneLayout().panes === PANES.TWO;
  const { t } = useTranslation();
  const router = useRouter();
  const { stageIndex: stageIndexParam } = useLocalSearchParams<{ stageIndex: string }>();
  const selection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const success = useHaptic(HAPTIC_FEEDBACK.SUCCESS);
  const progress = useUmrahGuideStore((state) => state.activeProgress);
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  const hasHistory = useUmrahGuideStore((state) => state.history.length > 0 || state.historyFailed);
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const {
    advanceStep,
    goToPreviousStep,
    completeStage,
    moveToNextStage,
    returnToPreviousStage,
    toggleChecklistItem,
    enterRite,
    resetProgress,
    setSelectedGender,
    startRest,
    dismissTooLong,
    endRiteAt,
    reopenRite,
  } = useUmrahGuideStore.getState();
  const [sheet, setSheet] = useState<Sheet>(SHEET.NONE);
  const [openedAt] = useState(() => new Date());
  // Set when the rite ends or the rest begins here, so the change is spoken.
  const [changedHere, setChangedHere] = useState(false);
  // The rite and step a take-back returns to, said once; cleared on the next move.
  const [reopenedTo, setReopenedTo] = useState<string | null>(null);
  // Bumped by a take-back, so reader focus goes to the step it returns to.
  const [reopens, setReopens] = useState(0);
  const stepCountRef = useRef<ViewInstance>(null);
  const screenReader = useScreenReader();
  const focusStep = useEffectEvent(() => {
    if (screenReader) focusOn(stepCountRef.current);
  });
  useEffect(() => {
    if (reopens > 0) focusStep();
  }, [reopens]);
  // A closing sheet reports late; it must not shut the sheet opened after it.
  const closeOnly = (kind: Sheet) => () => setSheet((open) => (open === kind ? SHEET.NONE : open));

  const stageIndex = parseInt(stageIndexParam || "0", 10);
  const stage = UMRAH_STAGES[stageIndex];

  // Only the rite under way is timed; rereading a finished one is not.
  const isCurrentRite = stageIndex === progress?.currentStageIndex;
  // A rite reopened on this screen is entered again, so its time runs on.
  const riteDone = stage !== undefined && progress?.completedStages.includes(stage.id) === true;
  useEffect(
    () => (isCurrentRite ? enterRite() : undefined),
    [enterRite, isCurrentRite, stageIndex, riteDone]
  );

  // Back after days away, the guide's home asks whether to go on or restart.
  const { becameActiveAt } = useAppVisibility();
  const clock = useClockOverride();
  useEffect(() => {
    if (becameActiveAt === 0) return;
    const latest = useUmrahGuideStore.getState().activeProgress;
    if (umrahResumeOf(latest, clock ?? new Date()) === UMRAH_RESUME.LONG_ABSENCE) {
      router.dismissTo(BACK_DESTINATION.UMRAH.href);
    }
  }, [becameActiveAt, clock, router]);

  // Checked on opening the rite and on each return to the app; the question
  // goes once it is answered, which marks the visit asked or closes it.
  // Not after days away: then the guide's home asks how to go on.
  const askedAt = clock ?? (becameActiveAt > 0 ? new Date(becameActiveAt) : openedAt);
  const tooLong =
    isCurrentRite &&
    progress !== null &&
    umrahResumeOf(progress, askedAt) !== UMRAH_RESUME.LONG_ABSENCE &&
    tooLongRite(progress, askedAt) !== null;

  const stepIndex = progress?.currentStepIndex ?? 0;
  const step = stage?.steps[stepIndex];
  // With no Umrah under way the bar still leads back to the guide.
  if (!stage || !progress || !step) {
    return (
      <ScreenSky>
        <Box paddingTop={insets.top}>
          <SkyOccluder>
            <ScreenHeader
              variant="bar"
              title={t("umrah.title")}
              back={{ fallback: BACK_DESTINATION.UMRAH }}
            />
          </SkyOccluder>
        </Box>
      </ScreenSky>
    );
  }

  const openStage = (index: number) =>
    router.replace({ pathname: "/umrah/step", params: { stageIndex: String(index) } });

  const isLastStage = stageIndex === UMRAH_STAGES.length - 1;

  // After a rite ends: the summary after the last, the rite complete before it.
  const afterRiteEnds = () => {
    setReopenedTo(null);
    if (isLastStage) router.replace("/umrah/complete");
    else setChangedHere(true);
  };

  const finishStage = () => {
    success();
    completeStage();
    afterRiteEnds();
  };

  const startNextRite = () => {
    selection();
    moveToNextStage();
    openStage(stageIndex + 1);
  };

  const onRest = () => {
    selection();
    startRest();
    setChangedHere(true);
  };

  const onReopen = () => {
    selection();
    reopenRite();
    setChangedHere(false);
    const reopened = useUmrahGuideStore.getState().activeProgress;
    const backTo = reopened
      ? umrahStepTitle(reopened, t, (text) => localizeDigits(text, locale, western))
      : null;
    setReopenedTo(
      backTo ? t("a11y.sentences", { first: t(stage.titleKey), second: backTo }) : null
    );
    setReopens((n) => n + 1);
  };

  const onEndSet = (end: Date) => {
    success();
    endRiteAt(end);
    afterRiteEnds();
  };

  const onNext = () => {
    selection();
    setReopenedTo(null);
    if (stepIndex < stage.steps.length - 1) advanceStep();
    else finishStage();
  };

  const onPrevious = () => {
    selection();
    setReopenedTo(null);
    if (stepIndex > 0) {
      goToPreviousStep();
      return;
    }
    returnToPreviousStage();
    openStage(stageIndex - 1);
  };

  const onAudience = (chosen: Gender) => {
    setSelectedGender(chosen);
    setSheet(SHEET.NONE);
  };

  const onStartOver = () => {
    setSheet(SHEET.NONE);
    resetProgress();
    router.dismissTo(BACK_DESTINATION.UMRAH.href);
  };

  const left = itemsLeft(step, progress.checklistState);
  const held = left > 0 ? t("umrah.step.itemsLeft", { count: left }) : null;
  const next = nextLabelKey(stageIndex, stepIndex, progress);
  const nextLabel = t(next.key, {
    ...(next.params ? { number: localizeDigits(String(next.params.number), locale, western) } : {}),
    ...(next.name ? { name: t(next.name) } : {}),
  });
  const action =
    step.deferrable && left > 0
      ? { label: t("umrah.step.later"), onPress: finishStage }
      : step.optional
        ? { label: t("umrah.step.skip"), onPress: onNext }
        : undefined;
  const count = localizeDigits(
    t("umrah.step.count", { current: stepIndex + 1, total: stage.steps.length }),
    locale,
    western
  );
  const audienceKey = audienceValueKey(audience);
  const finished = isCurrentRite ? finishedRiteOf(progress) : null;
  const stepCount = (
    <SkyOccluder style={{ alignSelf: "flex-start" }}>
      <Text ref={stepCountRef} size="sm" color="$mutedSky">
        {count}
      </Text>
    </SkyOccluder>
  );

  const currentStep = (
    <>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            variant="bar"
            title={t(stage.titleKey)}
            back={{ fallback: BACK_DESTINATION.UMRAH }}
            actions={[
              {
                icon: Ellipsis,
                label: t("umrah.home.menu"),
                hint: t("a11y.umrah.menuHint"),
                onPress: () => setSheet(SHEET.MENU),
              },
            ]}
          />
          {paired ? null : <UmrahRiteStrip progress={progress} />}
        </SkyOccluder>
      </Box>

      <BelowFixedBar>
        {hasNext(finished) ? (
          <UmrahRiteDone
            finished={finished}
            resting={progress.resting === true}
            announce={changedHere}
            onStart={startNextRite}
            onReopen={onReopen}
            // Ihram is not timed, so no rest after it is kept.
            onRest={finished.span ? onRest : undefined}
          />
        ) : null}
        {!hasNext(finished) && step.counts ? (
          <UmrahCounter
            step={{ ...step, counts: step.counts }}
            audience={audience}
            top={stepCount}
            onNext={onNext}
            onPrevious={onPrevious}
          />
        ) : null}
        {!hasNext(finished) && !step.counts ? (
          <>
            {/* Keyed by step, so each step opens at its top. */}
            <SkyScrollView key={step.id}>
              <SkyOccluder column>
                <ScreenContent gap="$2" paddingTop="$2" paddingBottom="$section">
                  {stepCount}
                  <UmrahStepBody
                    step={step}
                    audience={audience}
                    checked={progress.checklistState}
                    onToggle={toggleChecklistItem}
                  />
                </ScreenContent>
              </SkyOccluder>
            </SkyScrollView>

            <UmrahStepFooter
              nextLabel={nextLabel}
              onNext={onNext}
              held={held}
              onPrevious={onPrevious}
              canGoBack={stageIndex > 0 || stepIndex > 0}
              action={action}
            />
          </>
        ) : null}
      </BelowFixedBar>
    </>
  );

  return (
    <ScreenSky>
      <PanePair
        narrow={NARROW.END}
        start={
          <SkyScrollView
            contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
            <SkyOccluder column>
              <ScreenContent paddingTop="$group" paddingBottom="$section">
                <UmrahRiteList progress={progress} />
              </ScreenContent>
            </SkyOccluder>
          </SkyScrollView>
        }
        end={currentStep}
      />

      <SpokenStatus message={reopenedTo} queue />

      <UmrahGuideMenu
        isOpen={sheet === SHEET.MENU}
        audience={audienceKey ? t(audienceKey) : ""}
        onAudience={() => setSheet(SHEET.AUDIENCE)}
        onPrepare={() => router.push(BACK_DESTINATION.UMRAH_PREPARE.href)}
        onHistory={hasHistory ? () => router.push(BACK_DESTINATION.UMRAH_HISTORY.href) : undefined}
        onStartOver={() => setSheet(SHEET.START_OVER)}
        onClose={closeOnly(SHEET.MENU)}
      />
      <UmrahAudienceSheet
        isOpen={sheet === SHEET.AUDIENCE}
        current={audience}
        confirmLabel={t("common.save")}
        onConfirm={onAudience}
        onClose={closeOnly(SHEET.AUDIENCE)}
      />
      {isCurrentRite ? (
        <UmrahFinishedEarlierSheet
          // Waits behind a sheet the person opened; stays mounted to slide away.
          isOpen={tooLong && sheet === SHEET.NONE}
          progress={progress}
          now={askedAt}
          onStill={dismissTooLong}
          onSave={onEndSet}
        />
      ) : null}
      <UmrahStartOverSheet
        isOpen={sheet === SHEET.START_OVER}
        onConfirm={onStartOver}
        onClose={closeOnly(SHEET.START_OVER)}
      />
    </ScreenSky>
  );
};

export default UmrahStepScreen;
