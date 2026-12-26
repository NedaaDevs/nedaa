import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { BackHandler, ScrollView, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { SpokenStatus } from "@/components/ui/live-region";
import { HighlightEdge, useElevationShadow } from "@/components/ui/material/edge";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ELEVATION_LEVEL } from "@/constants/Elevation";
import { DURATION_MS } from "@/constants/Motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { StreakRun } from "@/hooks/useAthkarStreakRun";

export const SESSION_DONE_ID = "athkar-session-done";

/** Test ids for the parts a test reaches. */
export const SESSION_DONE_PART = {
  MARK: "athkar-session-done-mark",
  NEXT: "athkar-session-done-next",
  STREAK: "athkar-session-done-streak",
  COUNT: "athkar-session-done-count",
  PAGE: "athkar-session-done-page",
} as const;

/** The check's soft circle; no size token is 56. */
const MARK_SIZE = 56;
const MARK_ICON_SIZE = 26;

/** What the ending needs to fill the reader's place, not only a card in it. */
export type SessionDonePage = {
  /** How many different athkar were read; none draws no line. */
  read: number;
  /** Folds the page, or closes the screen it fills. */
  onDone: () => void;
};

type Props = {
  message: string;
  /** Says the message aloud; a card that opens finished is read by focus. */
  announce: boolean;
  /** The card's screen is the one in use. */
  front: boolean;
  /** Opens the session's list to read again. */
  onSeeAll?: () => void;
  /** Takes back the last count; null when there is none to take back. */
  onUndo: (() => void) | null;
  /** When the other period starts, under the card. */
  next?: string;
  /** The run, once the day shown has both sessions; absent for a collection. */
  streak?: StreakRun;
  /** Present while the ending is the whole page; absent for the card. */
  page?: SessionDonePage;
};

const FADE = FadeIn.duration(DURATION_MS.GENTLE);

const DoneMark = () => (
  <Box
    testID={SESSION_DONE_PART.MARK}
    width={MARK_SIZE}
    height={MARK_SIZE}
    borderRadius="$pill"
    backgroundColor="$accentSoft"
    alignItems="center"
    justifyContent="center"
    marginBottom="$2"
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants">
    <Icon as={Check} size={MARK_ICON_SIZE} color="$accentText" />
  </Box>
);

/** Drawn unseen until the credit, so its arrival moves neither button. */
const StreakLine = ({ credited, run }: { credited: boolean; run: string | undefined }) => (
  <Text
    testID={SESSION_DONE_PART.STREAK}
    opacity={credited ? 1 : 0}
    accessibilityElementsHidden={!credited}
    importantForAccessibility={credited ? "auto" : "no-hide-descendants"}
    size="md"
    fontWeight="600"
    color="$accentText"
    textAlign="center"
    marginTop="$2">
    {run}
  </Text>
);

type ActionsProps = Pick<Props, "onSeeAll" | "onUndo"> & {
  /** Keeps clear of the words above, where no other button does. */
  spaced?: boolean;
};

const DoneActions = ({ onSeeAll, onUndo, spaced = false }: ActionsProps) => {
  const { t } = useTranslation();
  const seeAll = t("athkar.done.seeAll");
  const undoLast = t("athkar.done.undoLast");
  return (
    <>
      {onSeeAll ? (
        <Button
          intent="outline"
          alignSelf="stretch"
          marginTop={spaced ? "$4" : undefined}
          onPress={onSeeAll}
          accessibilityLabel={seeAll}
          accessibilityHint={t("a11y.athkar.sessionListHint")}>
          <Button.Text textAlign="center">{seeAll}</Button.Text>
        </Button>
      ) : null}
      {onUndo ? (
        <Button
          intent="link"
          tone="accent"
          marginTop="$1"
          onPress={onUndo}
          accessibilityLabel={undoLast}
          accessibilityHint={t("a11y.athkar.undoLastHint")}>
          <Button.Text>{undoLast}</Button.Text>
        </Button>
      ) : null}
    </>
  );
};

type PageProps = ActionsProps &
  SessionDonePage & {
    message: string;
    front: boolean;
    next?: string;
    streak: ReactNode;
  };

/** The ending as the whole page: its words scroll, its ways on stay below. */
const DonePage = ({ message, front, read, onDone, next, streak, ...actions }: PageProps) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const done = t("feedback.success.done");

  const onHardwareBack = useEffectEvent(() => onDone());
  useEffect(() => {
    if (!front) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onHardwareBack();
      return true;
    });
    return () => subscription.remove();
  }, [front]);

  return (
    <Animated.View
      testID={SESSION_DONE_PART.PAGE}
      style={styles.page}
      entering={reduceMotion ? undefined : FADE}>
      <ScrollView contentContainerStyle={styles.words}>
        <VStack alignItems="center" paddingVertical="$5" paddingHorizontal="$2">
          <DoneMark />
          <Text
            accessibilityRole="header"
            size="3xl"
            bold
            typography="display"
            color="$fg"
            textAlign="center">
            {message}
          </Text>
          <Text size="lg" color="$mutedSky" textAlign="center" marginTop="$2">
            {t("athkar.focus.mayAllahAccept")}
          </Text>
          {read > 0 ? (
            <Text
              testID={SESSION_DONE_PART.COUNT}
              size="lg"
              fontWeight="600"
              color="$fg"
              textAlign="center"
              marginTop="$5">
              {t("athkar.done.count", { count: read })}
            </Text>
          ) : null}
          {streak}
          {next ? (
            <Text
              testID={SESSION_DONE_PART.NEXT}
              size="md"
              color="$mutedSky"
              textAlign="center"
              marginTop="$2">
              {next}
            </Text>
          ) : null}
        </VStack>
      </ScrollView>
      <VStack alignItems="center" gap="$2" paddingTop="$2" paddingBottom="$3">
        <Button size="lg" alignSelf="stretch" onPress={onDone} accessibilityLabel={done}>
          <Button.Text>{done}</Button.Text>
        </Button>
        <DoneActions {...actions} />
      </VStack>
    </Animated.View>
  );
};

/** Every dhikr is counted: the blessing, the streak, the list, undo, what is next. */
export const SessionDone = ({
  message,
  announce,
  front,
  onSeeAll,
  onUndo,
  next,
  streak,
  page,
}: Props) => {
  const { t } = useTranslation();
  const lift = useElevationShadow(ELEVATION_LEVEL.E2);
  const run = streak && t("athkar.streak.run", { count: streak.days });
  // The credit can land on a card that opened finished; the one in use says it.
  const [awaited, setAwaited] = useState(false);
  const awaits = front && streak !== undefined && (awaited || !streak.credited);
  if (awaits !== awaited) setAwaited(awaits);
  // Folding the page mounts the card's own status, which would say it again.
  const [saidOnPage, setSaidOnPage] = useState(false);
  const says = (announce || awaits) && (page !== undefined || !saidOnPage);
  const runSaid = streak?.credited && says ? run : undefined;
  if (page && runSaid !== undefined && !saidOnPage) setSaidOnPage(true);
  const streakLine = streak ? <StreakLine credited={streak.credited} run={run} /> : null;
  const spoken = (
    <>
      <SpokenStatus message={announce ? message : null} />
      <SpokenStatus message={runSaid ?? null} queue />
    </>
  );

  if (page) {
    return (
      <>
        <DonePage
          {...page}
          message={message}
          front={front}
          next={next}
          streak={streakLine}
          onSeeAll={onSeeAll}
          onUndo={onUndo}
        />
        {spoken}
      </>
    );
  }

  return (
    <VStack testID={SESSION_DONE_ID} marginTop="$3" gap="$3">
      <VStack
        alignItems="center"
        paddingTop="$5"
        paddingBottom="$3"
        paddingHorizontal="$4"
        borderRadius="$hero"
        backgroundColor="$raised"
        style={{ boxShadow: lift }}>
        <HighlightEdge owner={SESSION_DONE_ID} radius="$hero" />
        <DoneMark />
        <Text size="headline" fontWeight="600" color="$fg" textAlign="center">
          {message}
        </Text>
        <Text size="md" color="$muted" textAlign="center" marginTop="$1">
          {t("athkar.focus.mayAllahAccept")}
        </Text>
        {streakLine}
        <DoneActions onSeeAll={onSeeAll} onUndo={onUndo} spaced />
        {spoken}
      </VStack>
      {next ? (
        <Text testID={SESSION_DONE_PART.NEXT} size="sm" color="$muted" textAlign="center">
          {next}
        </Text>
      ) : null}
    </VStack>
  );
};

const styles = StyleSheet.create({
  page: { flex: 1 },
  words: { flexGrow: 1, justifyContent: "center" },
});
