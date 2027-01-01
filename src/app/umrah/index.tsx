import { useEffect, useState } from "react";
import { useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BookOpen, Clock, Ellipsis } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { StickyActionBar } from "@/components/ui/sticky-action-bar";
import { UmrahAudienceSheet } from "@/components/umrah/UmrahAudienceSheet";
import { UmrahGuideMenu } from "@/components/umrah/UmrahGuideMenu";
import { UmrahLargeHome } from "@/components/umrah/UmrahLargeHome";
import { UmrahResumeCard } from "@/components/umrah/UmrahResumeCard";
import { UmrahRiteList } from "@/components/umrah/UmrahRiteList";
import { UmrahStartOverSheet } from "@/components/umrah/UmrahStartOverSheet";
import { PANES } from "@/constants/Panes";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { TOAST_KIND } from "@/constants/Toast";
import { UMRAH_AUDIENCE_TEXT, UMRAH_STAGES } from "@/constants/UmrahGuide";
import { UMRAH_AUDIENCE, UMRAH_RESUME, type Gender } from "@/enums/umrah";
import { useHaptic } from "@/hooks/useHaptic";
import { useNextRiteText } from "@/hooks/useNextRiteText";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useUmrahLarge } from "@/hooks/useUmrahLarge";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useToastStore } from "@/stores/toast";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { ActiveProgress } from "@/types/umrah";
import { localizeDigits } from "@/utils/digits";
import { isSquat } from "@/utils/umrahLarge";
import { finishedRiteOf, hasTimedSomething, umrahResumeOf } from "@/utils/umrahResume";

/** Which sheet is open over the screen, if any. */
const SHEET = {
  NONE: "none",
  /** Asked once, on the first start, before the guide opens. */
  AUDIENCE_START: "audienceStart",
  /** Opened from the menu, to change the saved choice. */
  AUDIENCE_CHANGE: "audienceChange",
  MENU: "menu",
  /** Clears the Umrah and leaves the screen to start one. */
  START_OVER: "startOver",
  /** Clears the Umrah and opens the guide on a new one. */
  START_NEW: "startNew",
} as const;
type Sheet = (typeof SHEET)[keyof typeof SHEET];

/** The button's words: start the Umrah or the next rite, or go on with this one. */
const useActionLabel = (progress: ActiveProgress | null) => {
  const { t } = useTranslation();
  const ahead = useNextRiteText();
  if (!progress) return t("umrah.startUmrah");
  const next = finishedRiteOf(progress)?.next;
  const stage = UMRAH_STAGES[progress.currentStageIndex];
  return next
    ? ahead(next).start
    : t("umrah.home.continueRite", { rite: stage ? t(stage.titleKey) : "" });
};

/** The guide's home: where the person stands, the rites, and the way in. */
const UmrahHomeScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const selection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const now = useTodayClock();
  const paired = usePaneLayout().panes === PANES.TWO;
  const showToast = useToastStore((state) => state.show);
  const progress = useUmrahGuideStore((state) => state.activeProgress);
  const historyCount = useUmrahGuideStore((state) => state.history.length);
  const historyFailed = useUmrahGuideStore((state) => state.historyFailed);
  // Offered once one is saved, or when the list couldn't be read to retry it.
  const openHistory =
    historyCount > 0 || historyFailed
      ? () => router.push(BACK_DESTINATION.UMRAH_HISTORY.href)
      : undefined;
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const {
    startUmrah,
    resetProgress,
    setSelectedGender,
    finishFromAbsence,
    resumeFromAbsence,
    moveToNextStage,
    seedScreenshotProgress,
  } = useUmrahGuideStore.getState();
  const [sheet, setSheet] = useState<Sheet>(SHEET.NONE);
  const close = () => setSheet(SHEET.NONE);
  // A closing sheet reports late; it must not shut the sheet opened after it.
  const closeOnly =
    (...kinds: Sheet[]) =>
    () =>
      setSheet((open) => (kinds.includes(open) ? SHEET.NONE : open));

  const screenshotSeed = useScreenshotSeed("umrah");
  useEffect(() => {
    if (screenshotSeed) seedScreenshotProgress(screenshotSeed);
  }, [screenshotSeed, seedScreenshotProgress]);

  const resume = umrahResumeOf(progress, now);
  const large = useUmrahLarge(progress === null);
  const squat = isSquat(useWindowDimensions());
  const actionLabel = useActionLabel(progress);

  const openStep = (stageIndex: number) =>
    router.push({ pathname: "/umrah/step", params: { stageIndex: String(stageIndex) } });

  const begin = () => {
    startUmrah();
    openStep(0);
  };

  // Who the guide is for is asked once, before the first Umrah.
  const beginOrAsk = () => {
    if (audience === null) setSheet(SHEET.AUDIENCE_START);
    else begin();
  };

  const onStart = () => {
    selection();
    beginOrAsk();
  };

  const onContinue = () => {
    if (!progress) return;
    selection();
    if (resume === UMRAH_RESUME.LONG_ABSENCE) resumeFromAbsence();
    // Between rites, the way on starts the next one.
    if (finishedRiteOf(progress)?.next) {
      moveToNextStage();
      openStep(progress.currentStageIndex + 1);
      return;
    }
    openStep(progress.currentStageIndex);
  };

  const onFinish = async () => {
    const { saved } = await finishFromAbsence();
    showToast(
      saved
        ? { kind: TOAST_KIND.SUCCESS, message: t("umrah.absence.saved") }
        : { kind: TOAST_KIND.WARNING, message: t("umrah.absence.saveFailed") }
    );
  };

  const onAudience = (chosen: Gender) => {
    setSelectedGender(chosen);
    const starting = sheet === SHEET.AUDIENCE_START;
    close();
    if (starting) begin();
  };

  const onClear = () => {
    const startAgain = sheet === SHEET.START_NEW;
    close();
    resetProgress();
    if (startAgain) beginOrAsk();
  };

  // An unfinished Umrah offers its choices with its words instead.
  const action =
    resume === UMRAH_RESUME.LONG_ABSENCE
      ? null
      : { label: actionLabel, onPress: progress ? onContinue : onStart };

  const standing = {
    resume,
    progress,
    now,
    onContinue,
    onFinish: progress && hasTimedSomething(progress) ? onFinish : undefined,
    onStartNew: () => setSheet(SHEET.START_NEW),
  };

  const rows = (
    <ListGroup>
      <ListRow
        variant={LIST_ROW_VARIANT.GROUPED}
        icon={BookOpen}
        title={t("umrah.prepare.title")}
        status={t("umrah.home.prepareStatus")}
        onPress={() => router.push(BACK_DESTINATION.UMRAH_PREPARE.href)}
      />
      {openHistory ? (
        <ListRow
          variant={LIST_ROW_VARIANT.GROUPED}
          icon={Clock}
          title={t("umrah.history.title")}
          status={t("umrah.home.historyStatus")}
          value={
            historyCount > 0 ? localizeDigits(String(historyCount), locale, western) : undefined
          }
          onPress={openHistory}
        />
      ) : null}
    </ListGroup>
  );

  const audienceValue =
    audience === UMRAH_AUDIENCE.BOTH
      ? t("umrah.audience.bothValue")
      : audience
        ? t(UMRAH_AUDIENCE_TEXT[audience].title)
        : "";

  return (
    <ScreenSky>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            variant="bar"
            title={t("umrah.title")}
            back={{ fallback: BACK_DESTINATION.TOOLS }}
            actions={
              progress
                ? [
                    {
                      icon: Ellipsis,
                      label: t("umrah.home.menu"),
                      hint: t("a11y.umrah.menuHint"),
                      onPress: () => setSheet(SHEET.MENU),
                    },
                  ]
                : undefined
            }
          />
        </SkyOccluder>
      </Box>

      <BelowFixedBar>
        <SkyScrollView
          contentContainerStyle={large ? { flexGrow: 1, paddingBottom: insets.bottom } : undefined}>
          {large ? (
            <UmrahLargeHome large={large} audience={audience} action={action} {...standing}>
              {rows}
            </UmrahLargeHome>
          ) : (
            <>
              <PanePair
                narrow={NARROW.STACKED}
                start={
                  <SkyOccluder column>
                    <ScreenContent paddingTop="$group">
                      <UmrahResumeCard {...standing} />
                    </ScreenContent>
                  </SkyOccluder>
                }
                end={
                  <SkyOccluder column>
                    <ScreenContent paddingTop={paired ? "$group" : "$section"}>
                      <UmrahRiteList progress={progress} inline={squat && progress !== null} />
                    </ScreenContent>
                  </SkyOccluder>
                }
              />
              <SkyOccluder column>
                <ScreenContent paddingTop="$section" paddingBottom="$section">
                  {rows}
                </ScreenContent>
              </SkyOccluder>
            </>
          )}
        </SkyScrollView>
      </BelowFixedBar>

      {action && !large ? (
        <StickyActionBar
          state={STICKY_ACTION_STATE.READY}
          label={action.label}
          busyStatus={action.label}
          onPress={action.onPress}
          onSky={squat}
        />
      ) : null}

      <UmrahAudienceSheet
        isOpen={sheet === SHEET.AUDIENCE_START || sheet === SHEET.AUDIENCE_CHANGE}
        current={audience}
        confirmLabel={sheet === SHEET.AUDIENCE_START ? t("umrah.continue") : t("common.save")}
        onConfirm={onAudience}
        onClose={closeOnly(SHEET.AUDIENCE_START, SHEET.AUDIENCE_CHANGE)}
      />
      <UmrahGuideMenu
        isOpen={sheet === SHEET.MENU}
        audience={audienceValue}
        onAudience={() => setSheet(SHEET.AUDIENCE_CHANGE)}
        onPrepare={() => router.push(BACK_DESTINATION.UMRAH_PREPARE.href)}
        onHistory={openHistory}
        onStartOver={() => setSheet(SHEET.START_OVER)}
        onClose={closeOnly(SHEET.MENU)}
      />
      <UmrahStartOverSheet
        isOpen={sheet === SHEET.START_OVER || sheet === SHEET.START_NEW}
        onConfirm={onClear}
        onClose={closeOnly(SHEET.START_OVER, SHEET.START_NEW)}
      />
    </ScreenSky>
  );
};

export default UmrahHomeScreen;
