import { useState } from "react";
import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { useIsFocused } from "expo-router";
import Animated, { Easing, FadeIn } from "react-native-reanimated";

import { LookPreview } from "@/components/athkar/looks/LookPreview";
import { ATHKAR_LOOKS } from "@/components/athkar/looks/registry";
import { ReaderColumn } from "@/components/athkar/session/ReaderColumn";
import { SessionDone } from "@/components/athkar/session/SessionDone";
import { SessionListSheet } from "@/components/athkar/session/SessionListSheet";
import { Box } from "@/components/ui/box";
import { ClaimSkyBodies } from "@/components/ui/sky-background/bodies";
import { Skeleton } from "@/components/ui/skeleton";
import { StatePanel } from "@/components/ui/state-panel";
import { VStack } from "@/components/ui/vstack";
import type { AthkarLookId } from "@/constants/AthkarLook";
import { SESSION_STATUS } from "@/constants/AthkarSession";
import { DURATION_MS, SHEET_CURVE } from "@/constants/Motion";
import { useAthkarLookId } from "@/hooks/useAthkarLook";
import type { AthkarSession, SessionLoad } from "@/hooks/useAthkarSession";
import type { StreakRun } from "@/hooks/useAthkarStreakRun";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Test ids for the reader's states. */
export const SESSION_READER_PART = {
  LOADING: "athkar-session-loading",
} as const;

/** The reader's outline: the hero and the Focus row. */
const Loading = ({ label }: { label: string }) => (
  <VStack
    testID={SESSION_READER_PART.LOADING}
    flex={1}
    gap="$3"
    paddingTop="$3"
    accessible
    accessibilityLabel={label}
    accessibilityState={{ busy: true }}>
    <Box flex={1} borderRadius="$hero" overflow="hidden">
      <Skeleton variant="sharp" />
    </Box>
    <Box height="$14" borderRadius="$card" overflow="hidden">
      <Skeleton variant="sharp" />
    </Box>
  </VStack>
);

const LOOK_FADE = FadeIn.duration(DURATION_MS.GENTLE).easing(Easing.bezier(...SHEET_CURVE));

type SessionReaderProps = {
  session: AthkarSession;
  /** The session's name, over its list. */
  title: string;
  /** Said and shown when every dhikr is finished. */
  doneMessage: string;
  /** When the other period starts; absent for a collection. */
  doneNext?: string;
  /** The run, once the day shown has both sessions; absent for a collection. */
  doneStreak?: StreakRun;
  /** Absent where the reader opens only on a session already loaded. */
  load?: SessionLoad;
  onOpenFocus: () => void;
  /** Absent where the source has no audio session. */
  onStartAudio?: () => void;
  /** A look being tried on, drawn in place of the stored one. */
  trying?: AthkarLookId;
};

/** A session in the person's look: its states and its list, whatever its source. */
export const SessionReader = ({
  session,
  title,
  doneMessage,
  doneNext,
  doneStreak,
  load,
  onOpenFocus,
  onStartAudio,
  trying,
}: SessionReaderProps) => {
  const { t } = useTranslation();
  const { status } = session;
  const reduceMotion = useReducedMotion();
  const storedLook = useAthkarLookId();
  const lookId = trying ?? storedLook;
  const look = ATHKAR_LOOKS[lookId];
  // The look a screen opens in is there at once; one switched to fades in.
  const [shown, setShown] = useState(lookId);
  const [switched, setSwitched] = useState(false);
  if (lookId !== shown) {
    setShown(lookId);
    setSwitched(true);
  }

  const [listOpen, setListOpen] = useState(false);
  // The list shuts with the state it reads, and stays shut when it returns.
  if (listOpen && status === SESSION_STATUS.LOADING) setListOpen(false);
  // A session that ends under the reader is said aloud; one opened finished is read by focus.
  const [wasReady, setWasReady] = useState(false);
  if (status === SESSION_STATUS.READY && !wasReady) setWasReady(true);
  // Leaving the tab, or another session here, ends the undo.
  const front = useIsFocused();
  if (wasReady && !front && status === SESSION_STATUS.DONE) setWasReady(false);
  const [named, setNamed] = useState(title);
  if (title !== named) {
    setNamed(title);
    setWasReady(false);
  }

  const body = () => {
    // A finished session has no count to try a look on.
    if (status === SESSION_STATUS.DONE && trying) return <LookPreview look={trying} />;
    if (status === SESSION_STATUS.DONE) {
      return (
        <ReaderColumn>
          <SessionDone
            message={doneMessage}
            announce={wasReady}
            front={front}
            onSeeAll={() => setListOpen(true)}
            onUndo={wasReady ? session.undoLast : null}
            next={doneNext}
            streak={doneStreak}
          />
        </ReaderColumn>
      );
    }
    if (status === SESSION_STATUS.READY) {
      return (
        <>
          {look.drawsSun ? <ClaimSkyBodies /> : null}
          <look.Reader
            session={session}
            onOpenList={() => setListOpen(true)}
            onOpenFocus={onOpenFocus}
            onStartAudio={onStartAudio}
            trying={trying !== undefined}
          />
        </>
      );
    }
    if (load?.settled) {
      return (
        <ReaderColumn paddingTop="$3">
          <StatePanel
            title={t("athkar.session.loadError.title")}
            body={t("athkar.session.loadError.body")}
            action={load.retry && { label: t("common.retry"), onPress: load.retry }}
          />
        </ReaderColumn>
      );
    }
    return (
      <ReaderColumn flex={1}>
        <Loading label={t("athkar.loading.initializing")} />
      </ReaderColumn>
    );
  };

  return (
    <VStack flex={1}>
      <Animated.View
        key={lookId}
        style={styles.look}
        entering={switched && !reduceMotion ? LOOK_FADE : undefined}>
        {body()}
      </Animated.View>
      <SessionListSheet
        open={listOpen}
        title={title}
        items={session.items}
        counts={session.counts}
        index={session.index}
        // A finished session's list is read only.
        onJump={status === SESSION_STATUS.READY ? session.jumpTo : undefined}
        onClose={() => setListOpen(false)}
      />
    </VStack>
  );
};

const styles = StyleSheet.create({ look: { flex: 1 } });
