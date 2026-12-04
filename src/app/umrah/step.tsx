import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { Ellipsis } from "lucide-react-native";

import { Background } from "@/components/ui/background";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { UmrahAudienceSheet } from "@/components/umrah/UmrahAudienceSheet";
import { UmrahCounter } from "@/components/umrah/UmrahCounter";
import { UmrahGuideMenu } from "@/components/umrah/UmrahGuideMenu";
import { UmrahRiteStrip } from "@/components/umrah/UmrahRiteStrip";
import { UmrahStartOverSheet } from "@/components/umrah/UmrahStartOverSheet";
import { UmrahStepBody } from "@/components/umrah/UmrahStepBody";
import { UmrahStepFooter } from "@/components/umrah/UmrahStepFooter";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { UMRAH_LAPS, UMRAH_STAGES, UMRAH_TIMED_RITES } from "@/constants/UmrahGuide";
import { UMRAH_RESUME, UMRAH_STAGE, type Gender, type TimedRite } from "@/enums/umrah";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useHaptic } from "@/hooks/useHaptic";
import { useClockOverride } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { ActiveProgress, Stage, SubStep } from "@/types/umrah";
import { localizeDigits } from "@/utils/digits";
import { audienceValueKey } from "@/utils/umrahAudience";
import { lapsCounted } from "@/utils/umrahLaps";
import { umrahResumeOf } from "@/utils/umrahResume";

/** Which sheet is open over the step, if any. */
const SHEET = {
  NONE: "none",
  MENU: "menu",
  AUDIENCE: "audience",
  START_OVER: "startOver",
} as const;
type Sheet = (typeof SHEET)[keyof typeof SHEET];

const isTimed = (stage: Stage) => UMRAH_TIMED_RITES.includes(stage.id as TimedRite);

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
  if (isTimed(stage)) return { key: "umrah.step.finishRite", name: stage.titleKey };
  return { key: "umrah.nextStage", name: nextStage.titleKey };
};

/** The items of a step's checklist still unticked. */
const itemsLeft = (step: SubStep, checked: Record<string, boolean>) =>
  (step.checklistItems ?? []).filter((item) => !checked[item]).length;

/** One step of the Umrah under way: its rite, its text, and the way on. */
const UmrahStepScreen = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { stageIndex: stageIndexParam } = useLocalSearchParams<{ stageIndex: string }>();
  const selection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const success = useHaptic(HAPTIC_FEEDBACK.SUCCESS);
  const progress = useUmrahGuideStore((state) => state.activeProgress);
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  const hasHistory = useUmrahGuideStore((state) => state.history.length > 0);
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
  } = useUmrahGuideStore.getState();
  const [sheet, setSheet] = useState<Sheet>(SHEET.NONE);
  // A closing sheet reports late; it must not shut the sheet opened after it.
  const closeOnly = (kind: Sheet) => () => setSheet((open) => (open === kind ? SHEET.NONE : open));

  const stageIndex = parseInt(stageIndexParam || "0", 10);
  const stage = UMRAH_STAGES[stageIndex];

  // Only the rite under way is timed; rereading a finished one is not.
  const isCurrentRite = stageIndex === progress?.currentStageIndex;
  useEffect(
    () => (isCurrentRite ? enterRite() : undefined),
    [enterRite, isCurrentRite, stageIndex]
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

  const stepIndex = progress?.currentStepIndex ?? 0;
  const step = stage?.steps[stepIndex];
  // With no Umrah under way the bar still leads back to the guide.
  if (!stage || !progress || !step) {
    return (
      <Background>
        <ScreenHeader
          variant="bar"
          title={t("umrah.title")}
          back={{ fallback: BACK_DESTINATION.UMRAH }}
        />
      </Background>
    );
  }

  const openStage = (index: number) =>
    router.replace({ pathname: "/umrah/step", params: { stageIndex: String(index) } });

  // Ends this rite and opens the next, or the summary after the last.
  const finishStage = () => {
    success();
    completeStage();
    if (stageIndex === UMRAH_STAGES.length - 1) {
      router.replace("/umrah/complete");
      return;
    }
    moveToNextStage();
    openStage(stageIndex + 1);
  };

  const onNext = () => {
    selection();
    if (stepIndex < stage.steps.length - 1) advanceStep();
    else finishStage();
  };

  const onPrevious = () => {
    selection();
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
  const stepCount = (
    <SkyOccluder style={{ alignSelf: "flex-start" }}>
      <Text size="sm" color="$mutedSky">
        {count}
      </Text>
    </SkyOccluder>
  );

  return (
    <Background>
      <SkyOccluder>
        <ScreenHeader
          variant="bar"
          title={t(stage.titleKey)}
          back={{ fallback: BACK_DESTINATION.UMRAH }}
          action={{
            icon: Ellipsis,
            label: t("umrah.home.menu"),
            onPress: () => setSheet(SHEET.MENU),
          }}
        />
        <UmrahRiteStrip progress={progress} />
      </SkyOccluder>

      {step.counts ? (
        <UmrahCounter
          step={{ ...step, counts: step.counts }}
          audience={audience}
          top={stepCount}
          onNext={onNext}
          onPrevious={onPrevious}
        />
      ) : (
        <>
          {/* Keyed by step, so each step opens at its top. */}
          <ScrollView key={step.id}>
            <ScreenContent gap="$2" paddingTop="$2" paddingBottom="$section">
              {stepCount}
              <UmrahStepBody
                step={step}
                audience={audience}
                checked={progress.checklistState}
                onToggle={toggleChecklistItem}
              />
            </ScreenContent>
          </ScrollView>

          <UmrahStepFooter
            nextLabel={nextLabel}
            onNext={onNext}
            held={held}
            onPrevious={onPrevious}
            canGoBack={stageIndex > 0 || stepIndex > 0}
            action={action}
          />
        </>
      )}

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
      <UmrahStartOverSheet
        isOpen={sheet === SHEET.START_OVER}
        onConfirm={onStartOver}
        onClose={closeOnly(SHEET.START_OVER)}
      />
    </Background>
  );
};

export default UmrahStepScreen;
