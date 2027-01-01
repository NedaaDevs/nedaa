import { createContext, use, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { differenceInHours } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahRestBegan } from "@/components/umrah/UmrahRiteTime";
import { SAI_WAY_HEADING, UMRAH_STAGES, UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import { UMRAH_COUNTED_RITE, UMRAH_RESUME, type UmrahResume } from "@/enums/umrah";
import { useClockTime } from "@/hooks/useClockTime";
import { useNextRiteText } from "@/hooks/useNextRiteText";
import { useRiteDoneTitle } from "@/hooks/useRiteDoneTitle";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { ActiveProgress } from "@/types/umrah";
import { getDateLocale } from "@/utils/date";
import { localizeDigits } from "@/utils/digits";
import { lapStepOf, saiDirectionOf } from "@/utils/umrahLaps";
import { finishedRiteOf, makkahDaysBetween } from "@/utils/umrahResume";
import { umrahStepTitle } from "@/utils/umrahStepTitle";

/** Test ids for the card and its actions. */
export const UMRAH_RESUME_PART = {
  CARD: "umrah-resume-card",
  CONTINUE: "umrah-resume-continue",
  FINISH: "umrah-resume-finish",
  START_NEW: "umrah-resume-start-new",
} as const;

/** The step the person is on, by name, in the app's digits. */
export const useUmrahStepTitle = (progress: ActiveProgress | null) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  if (!progress) return null;
  return umrahStepTitle(progress, t, (text) => localizeDigits(text, locale, western));
};

/** The rite and step the person is on, as the guide names them. */
const useUmrahPlace = (progress: ActiveProgress) => {
  const { t } = useTranslation();
  const stage = UMRAH_STAGES[progress.currentStageIndex];
  const rite = stage ? t(stage.titleKey) : "";
  const stepTitle = useUmrahStepTitle(progress);
  // A finished rite has no lap under way, however many were counted.
  const lap = finishedRiteOf(progress) ? null : lapStepOf(progress);
  const lapTitle = lap ? stepTitle : null;
  const way = lap?.rite === UMRAH_COUNTED_RITE.SAI ? saiDirectionOf(lap.lap) : null;
  return {
    rite,
    /** The lap under way, for the count steps that name where they stand. */
    lapStep: lapTitle,
    place: lapTitle ? t("umrah.home.riteStep", { rite, step: lapTitle }) : rite,
    direction: way ? t(SAI_WAY_HEADING[way]) : null,
  };
};

type LongAbsenceActions = {
  onContinue: () => void;
  /** Absent when nothing was timed, so there is no record to save. */
  onFinish?: () => void;
  onStartNew: () => void;
};

export type UmrahResumeProps = {
  resume: UmrahResume;
  progress: ActiveProgress | null;
  now: Date;
} & LongAbsenceActions;

/** The words on the sky beside or above a drawing that shows the lap under way. */
type OnSky = { centred: boolean };

/** Set where the words stand on the sky; null in the card. */
const OnSkyContext = createContext<OnSky | null>(null);

/** The words' alignment, and the quiet ink their ground takes. */
const useWordsLook = () => {
  const sky = use(OnSkyContext);
  return {
    textAlign: sky?.centred ? "center" : undefined,
    quiet: sky ? "$mutedSky" : "$muted",
    large: sky !== null,
    centred: sky?.centred ?? false,
  } as const;
};

const Kicker = ({ children }: { children: string }) => {
  const { textAlign } = useWordsLook();
  return (
    <Text size="helper" bold typography="helper" color="$accentText" textAlign={textAlign}>
      {children}
    </Text>
  );
};

const Title = ({ children }: { children: string }) => {
  const { textAlign, large } = useWordsLook();
  return (
    <Text
      size={large ? "heading" : "xl"}
      bold
      typography="titleLoose"
      color="$fg"
      textAlign={textAlign}
      accessibilityRole="header">
      {children}
    </Text>
  );
};

/** A line under the title. */
const Line = ({ size = "md", ...props }: ComponentProps<typeof Text>) => {
  const { textAlign } = useWordsLook();
  return <Text size={size} color="$fg" textAlign={textAlign} {...props} />;
};

/** A quiet line: when the last step was, or a note. */
const QuietLine = (props: ComponentProps<typeof Text>) => {
  const { quiet } = useWordsLook();
  return <Line size="sm" typography="helper" color={quiet} {...props} />;
};

const Words = ({ resume, progress, now, ...actions }: UmrahResumeProps) => {
  const { t } = useTranslation();
  if (progress && resume !== UMRAH_RESUME.NOT_STARTED) {
    return <Started resume={resume} progress={progress} now={now} {...actions} />;
  }
  return (
    <VStack gap="$2">
      <Kicker>{t("umrah.home.newKicker")}</Kicker>
      <Title>{t("umrah.home.newTitle")}</Title>
      <Line size="sm" typography="body">
        {t("umrah.home.newBody")}
      </Line>
      <QuietLine size="helper">{t("umrah.home.newNote")}</QuietLine>
    </VStack>
  );
};

/** Where the person stands in the guide, and what they can do from there. */
export const UmrahResumeCard = (props: UmrahResumeProps) => (
  <Card size="lg" testID={UMRAH_RESUME_PART.CARD}>
    <Words {...props} />
  </Card>
);

/** The same words on the sky, with the lap left to the drawing beside them. */
export const UmrahResumeOnSky = ({ centred, ...props }: UmrahResumeProps & OnSky) => (
  <OnSkyContext value={{ centred }}>
    <Words {...props} />
  </OnSkyContext>
);

type StartedProps = {
  resume: UmrahResume;
  progress: ActiveProgress;
  now: Date;
} & LongAbsenceActions;

const Started = ({ resume, progress, now, onContinue, onFinish, onStartNew }: StartedProps) => {
  const { t } = useTranslation();
  const { textAlign, quiet, large, centred } = useWordsLook();
  const clock = useClockTime();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const { place, direction, lapStep, rite } = useUmrahPlace(progress);
  const lastStep = new Date(progress.updatedAt);
  const time = clock(lastStep, UMRAH_TIME_ZONE);

  const date = localizeDigits(
    formatInTimeZone(lastStep, UMRAH_TIME_ZONE, "d MMMM", { locale: getDateLocale(locale) }),
    locale,
    western
  );
  const days = makkahDaysBetween(lastStep, now);

  // The same sentence twice: drawn with the time's figures, spoken in words.
  const when = (spokenTime: boolean) => {
    const at = spokenTime ? time.spoken : time.shown;
    if (resume === UMRAH_RESUME.LONG_ABSENCE) {
      return t("umrah.home.lastStepDaysAgo", { count: days, date, time: at });
    }
    if (resume === UMRAH_RESUME.AWAY) {
      const hours = differenceInHours(now, lastStep);
      // Past midnight in Makkah, the time alone would point at today.
      return days > 0
        ? t("umrah.home.lastStepHoursAgoOn", { count: hours, date, time: at })
        : t("umrah.home.lastStepHoursAgo", { count: hours, time: at });
    }
    return t("umrah.home.lastStepAt", { time: at });
  };

  const finished = finishedRiteOf(progress);
  const nextRiteText = useNextRiteText();
  const ahead = finished?.next ? nextRiteText(finished.next) : null;
  const doneTitle = useRiteDoneTitle();

  if (resume === UMRAH_RESUME.LONG_ABSENCE) {
    // Stopped between rites: the rite done is the status, the next the way on.
    const continueLabelOf = () => {
      if (ahead) return ahead.start;
      if (lapStep) return t("umrah.home.continueFrom", { step: lapStep });
      return t("umrah.home.continueRite", { rite });
    };
    const continueLabel = continueLabelOf();
    const status =
      finished && ahead ? doneTitle(finished.stage) : t("umrah.home.stoppedAt", { place });
    return (
      <VStack gap="$group">
        <VStack gap="$2">
          <Title>{t("umrah.home.unfinishedTitle")}</Title>
          <Line>{status}</Line>
          <QuietLine accessibilityLabel={when(true)}>{when(false)}</QuietLine>
        </VStack>
        <VStack gap="$2">
          <Button
            testID={UMRAH_RESUME_PART.CONTINUE}
            size="lg"
            onPress={onContinue}
            accessibilityRole="button"
            accessibilityLabel={continueLabel}>
            <Button.Text>{continueLabel}</Button.Text>
          </Button>
          {onFinish ? (
            <Button
              intent="outline"
              testID={UMRAH_RESUME_PART.FINISH}
              size="lg"
              onPress={onFinish}
              accessibilityRole="button"
              accessibilityLabel={t("umrah.home.finishAndSave")}>
              <Button.Text>{t("umrah.home.finishAndSave")}</Button.Text>
            </Button>
          ) : null}
          <Button
            size="lg"
            intent="link"
            testID={UMRAH_RESUME_PART.START_NEW}
            onPress={onStartNew}
            accessibilityRole="button"
            accessibilityLabel={t("umrah.home.startNew")}>
            <Button.Text>{t("umrah.home.startNew")}</Button.Text>
          </Button>
        </VStack>
        <QuietLine size="helper">{t("umrah.home.nothingCleared")}</QuietLine>
      </VStack>
    );
  }

  if (finished && ahead) {
    const restBegan = progress.resting && finished.span ? finished.span.end : null;
    return (
      <VStack gap="$2">
        <Kicker>{t("umrah.home.whereKicker")}</Kicker>
        <Title>{restBegan ? ahead.resting : doneTitle(finished.stage)}</Title>
        {restBegan ? (
          <UmrahRestBegan at={restBegan} color={quiet} textAlign={textAlign} />
        ) : (
          <>
            <Line>{ahead.nextLine}</Line>
            <QuietLine accessibilityLabel={when(true)}>{when(false)}</QuietLine>
          </>
        )}
      </VStack>
    );
  }

  return (
    <VStack gap="$2">
      {/* Over the drawing the title says it alone. */}
      {centred ? null : <Kicker>{t("umrah.home.whereKicker")}</Kicker>}
      <Title>{large ? rite : place}</Title>
      {direction && !large ? <Line>{direction}</Line> : null}
      <QuietLine accessibilityLabel={when(true)}>{when(false)}</QuietLine>
    </VStack>
  );
};
