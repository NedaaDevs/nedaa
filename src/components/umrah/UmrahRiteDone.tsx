import { useTranslation } from "react-i18next";
import { MotiView } from "moti";
import { Check, Clock } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { SpokenStatus } from "@/components/ui/live-region";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahStepBar } from "@/components/umrah/UmrahStepBar";
import {
  UmrahRestBegan,
  UmrahRiteTime,
  useRestBegan,
  useRiteTook,
} from "@/components/umrah/UmrahRiteTime";
import { UMRAH_STAGE } from "@/enums/umrah";
import { type NextRiteText, useNextRiteText } from "@/hooks/useNextRiteText";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useRiteDoneTitle } from "@/hooks/useRiteDoneTitle";
import type { Stage } from "@/types/umrah";
import type { FinishedRite } from "@/utils/umrahResume";

/** Test ids for the parts tests reach. */
export const UMRAH_RITE_DONE_PART = {
  START: "umrah-rite-done-start",
  REST: "umrah-rite-done-rest",
  REOPEN: "umrah-rite-done-reopen",
} as const;

/** How long the tick takes to appear. */
const TICK_FADE_MS = 200;

type Props = {
  finished: FinishedRite & { next: Stage };
  resting: boolean;
  /** Says the new state: the rite ended or the rest began on this screen. */
  announce: boolean;
  onStart: () => void;
  /** Takes the rite back where it ended, Ihram at its intention; keeps laps. */
  onReopen: () => void;
  /** Absent where no rest is kept, as after Ihram, which is not timed. */
  onRest?: () => void;
};

/** A rite just finished, or the rest after it, and the way into the next. */
export const UmrahRiteDone = ({
  finished,
  resting,
  announce,
  onStart,
  onReopen,
  onRest,
}: Props) => {
  const { t } = useTranslation();
  const { stage, next, span } = finished;
  const rite = t(stage.titleKey);
  const ahead = useNextRiteText()(next);
  const took = useRiteTook();
  const restBegan = useRestBegan();
  const done = useRiteDoneTitle()(stage);
  const reopenLabel =
    stage.id === UMRAH_STAGE.IHRAM
      ? t("umrah.riteDone.notInIhram")
      : t("umrah.riteDone.notFinished");
  // Said once, on the screen where the rite ended or the rest began.
  const announcement = () => {
    if (!announce) return null;
    if (resting && span) {
      return t("a11y.sentences", {
        first: ahead.resting,
        second: restBegan(span.end).spoken,
      });
    }
    const ended = span
      ? t("a11y.sentences", { first: done, second: took(rite, span.minutes).spoken })
      : done;
    return t("a11y.sentences", { first: ended, second: ahead.nextLine });
  };
  return (
    <>
      <SkyScrollView>
        <SkyOccluder column>
          <ScreenContent gap="$group" paddingTop="$2" paddingBottom="$section">
            {resting && span ? (
              <Resting ahead={ahead} next={next} restBegan={span.end} />
            ) : (
              <>
                <VStack alignItems="center" gap="$1" paddingVertical="$2">
                  <Tick resting={false} />
                  <Title>{done}</Title>
                  {span ? <UmrahRiteTime rite={rite} span={span} centered onSky /> : null}
                </VStack>
                <AheadCard
                  kicker={t("umrah.step.next")}
                  title={ahead.name}
                  body={t(next.subtitleKey)}
                  spoken={t("a11y.sentences", {
                    first: ahead.nextLine,
                    second: t(next.subtitleKey),
                  })}
                />
              </>
            )}
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>
      <SpokenStatus message={announcement()} queue />

      <UmrahStepBar>
        {/* Not offered in a rest: there the screen is about the rite ahead. */}
        {resting ? null : (
          <Button
            size="lg"
            intent="link"
            testID={UMRAH_RITE_DONE_PART.REOPEN}
            onPress={onReopen}
            accessibilityRole="button"
            accessibilityLabel={reopenLabel}
            accessibilityHint={t("a11y.umrah.reopenRiteHint", { rite })}>
            <Button.Text>{reopenLabel}</Button.Text>
          </Button>
        )}
        {!resting && onRest ? (
          <Button
            size="lg"
            intent="outline"
            testID={UMRAH_RITE_DONE_PART.REST}
            onPress={onRest}
            accessibilityRole="button"
            accessibilityLabel={ahead.rest}>
            <Button.Text>{ahead.rest}</Button.Text>
          </Button>
        ) : null}
        {/* The main action sits lower, nearer the thumb. */}
        <Button
          size="lg"
          intent="primary"
          testID={UMRAH_RITE_DONE_PART.START}
          onPress={onStart}
          accessibilityRole="button"
          accessibilityLabel={ahead.start}>
          <Button.Text>{ahead.start}</Button.Text>
        </Button>
      </UmrahStepBar>
    </>
  );
};

type RestingProps = { ahead: NextRiteText; next: Stage; restBegan: Date };

/** The rest: when it began, how it is kept, and the next rite's first step. */
const Resting = ({ ahead, next, restBegan }: RestingProps) => {
  const { t } = useTranslation();
  const firstStep = next.steps[0];
  const stepTitle = firstStep ? t(firstStep.titleKey) : "";
  const stepText = firstStep?.descriptionKey ? t(firstStep.descriptionKey) : null;
  const kicker = t("umrah.rest.firstStep", { rite: ahead.name });
  return (
    <>
      <VStack alignItems="center" gap="$1" paddingVertical="$2">
        <Tick resting />
        <Title>{ahead.resting}</Title>
        <UmrahRestBegan at={restBegan} textAlign="center" />
      </VStack>
      <Text size="xl" typography="body" color="$mutedSky">
        {t("umrah.rest.note", { rite: ahead.name })}
      </Text>
      {firstStep ? (
        <AheadCard
          kicker={kicker}
          title={stepTitle}
          body={stepText}
          spoken={t("a11y.sentences", {
            first: kicker,
            second: stepText
              ? t("a11y.sentences", { first: stepTitle, second: stepText })
              : stepTitle,
          })}
        />
      ) : null}
    </>
  );
};

type AheadCardProps = { kicker: string; title: string; body: string | null; spoken: string };

/** What comes next, read as one line: the next rite, or its first step. */
const AheadCard = ({ kicker, title, body, spoken }: AheadCardProps) => (
  <Card variant="outline" gap="$1" accessible accessibilityLabel={spoken}>
    <Text size="md" bold typography="helper" color="$mutedSky">
      {kicker}
    </Text>
    <Text size="headline" bold typography="title" color="$fg">
      {title}
    </Text>
    {body ? (
      <Text size="label" typography="body" color="$mutedSky">
        {body}
      </Text>
    ) : null}
  </Card>
);

const Title = ({ children }: { children: string }) => (
  <Text
    size="heading"
    bold
    typography="title"
    color="$fg"
    textAlign="center"
    accessibilityRole="header">
    {children}
  </Text>
);

/** The finished rite's tick, or the outlined clock of a rest; fades in. */
const Tick = ({ resting }: { resting: boolean }) => {
  const reduceMotion = useReducedMotion();
  return (
    <MotiView
      from={{ opacity: reduceMotion ? 1 : 0 }}
      animate={{ opacity: 1 }}
      transition={{ type: "timing", duration: reduceMotion ? 0 : TICK_FADE_MS }}>
      <Box
        width="$16"
        height="$16"
        marginBottom="$2"
        borderRadius="$pill"
        alignItems="center"
        justifyContent="center"
        backgroundColor={resting ? "transparent" : "$fg"}
        borderWidth={resting ? 2 : 0}
        borderColor="$fg"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Icon as={resting ? Clock : Check} size="3xl" color={resting ? "$fg" : "$bg"} />
      </Box>
    </MotiView>
  );
};
