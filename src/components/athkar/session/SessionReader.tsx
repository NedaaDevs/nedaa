import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useIsFocused } from "expo-router";
import Animated, { Easing, FadeIn } from "react-native-reanimated";

import { LookPreview } from "@/components/athkar/looks/LookPreview";
import { ATHKAR_LOOKS } from "@/components/athkar/looks/registry";
import { ReaderColumn } from "@/components/athkar/session/ReaderColumn";
import { SessionDone } from "@/components/athkar/session/SessionDone";
import {
  SessionList,
  SessionListTitle,
  SESSION_LIST_LEAD_ROWS,
  SESSION_LIST_ROW_MIN_HEIGHT,
} from "@/components/athkar/session/SessionList";
import { SessionListSheet } from "@/components/athkar/session/SessionListSheet";
import { Box } from "@/components/ui/box";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { SkyOccluder } from "@/components/ui/sky-background";
import { ClaimSkyBodies } from "@/components/ui/sky-background/bodies";
import { Skeleton } from "@/components/ui/skeleton";
import { StatePanel } from "@/components/ui/state-panel";
import { VStack } from "@/components/ui/vstack";
import type { AthkarLookId } from "@/constants/AthkarLook";
import { SESSION_STATUS } from "@/constants/AthkarSession";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { DURATION_MS, SHEET_CURVE } from "@/constants/Motion";
import { PANES } from "@/constants/Panes";
import { useAthkarLookId } from "@/hooks/useAthkarLook";
import type { AthkarSession, SessionLoad } from "@/hooks/useAthkarSession";
import type { StreakRun } from "@/hooks/useAthkarStreakRun";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useSessionDonePage } from "@/hooks/useSessionDonePage";

/** Test ids for the reader's states. */
export const SESSION_READER_PART = {
  LOADING: "athkar-session-loading",
  /** The list beside the reader. */
  LIST: "athkar-session-list",
  /** Where the sky's sun dims behind the reader. */
  SKY: "athkar-session-sky",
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
  sessionId: string;
  progressDay: number | null;
  /** The session's name, over its list. */
  title: string;
  /** Said and shown when every dhikr is finished. */
  doneMessage: string;
  /** When the other period starts; absent for a collection. */
  doneNext?: string;
  /** The run, once the day shown has both sessions; absent for a collection. */
  doneStreak?: StreakRun;
  /** The morning or evening session, not a collection. */
  daily?: boolean;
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
  sessionId,
  progressDay,
  title,
  doneMessage,
  doneNext,
  doneStreak,
  daily = false,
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

  const layout = usePaneLayout();
  const hasList = status !== SESSION_STATUS.LOADING && trying === undefined;
  const beside = hasList && layout.panes === PANES.TWO;
  const [listOpen, setListOpen] = useState(false);
  if (listOpen && (beside || status === SESSION_STATUS.LOADING)) setListOpen(false);
  const openList = beside ? undefined : () => setListOpen(true);
  const list = {
    items: session.items,
    counts: session.counts,
    index: session.index,
    onJump: status === SESSION_STATUS.READY ? session.jumpTo : undefined,
  };
  // A session that ends under the reader is said aloud; one opened finished is read by focus.
  const [wasReady, setWasReady] = useState(false);
  if (status === SESSION_STATUS.READY && !wasReady) setWasReady(true);
  // Leaving the tab, or another session here, ends the undo.
  const front = useIsFocused();
  if (wasReady && !front && status === SESSION_STATUS.DONE) setWasReady(false);
  const finishedHere = wasReady && status === SESSION_STATUS.DONE;
  const { page, folded, undo } = useSessionDonePage({
    session,
    finishedHere: finishedHere && front && trying === undefined,
    daily,
    path: BACK_DESTINATION.ATHKAR.href,
  });
  const [named, setNamed] = useState(title);
  if (title !== named) {
    setNamed(title);
    setWasReady(false);
  }

  const listKey = `${sessionId}:${progressDay}`;
  const listView = useRef<ScrollViewInstance>(null);
  const listAt = useRef<{ key: string; y: number } | null>(null);
  const positions = useRef<{ key: string; rows: Map<number, number> } | null>(null);
  const showCurrent = useCallback(
    (y: number) => {
      if (listAt.current?.key === listKey) return;
      const lead = SESSION_LIST_LEAD_ROWS * SESSION_LIST_ROW_MIN_HEIGHT;
      listView.current?.scrollTo({ y: Math.max(0, y - lead), animated: false });
    },
    [listKey]
  );
  const measureRow = (index: number, y: number) => {
    if (positions.current?.key !== listKey) positions.current = { key: listKey, rows: new Map() };
    positions.current.rows.set(index, y);
    if (index === session.index) showCurrent(y);
  };
  useLayoutEffect(() => {
    if (listAt.current?.key !== listKey) listAt.current = null;
    if (!beside || session.index === null || positions.current?.key !== listKey) return;
    const y = positions.current.rows.get(session.index);
    if (y !== undefined) showCurrent(y);
  }, [beside, listKey, session.index, showCurrent]);
  const keepPlace = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    listAt.current = { key: listKey, y: nativeEvent.contentOffset.y };
  };
  const restorePlace = () => {
    if (listAt.current?.key === listKey) {
      listView.current?.scrollTo({ y: listAt.current.y, animated: false });
    }
  };

  const body = () => {
    // A finished session has no count to try a look on.
    if (status === SESSION_STATUS.DONE && trying) return <LookPreview look={trying} />;
    if (status === SESSION_STATUS.DONE) {
      return (
        <ReaderColumn flex={page ? 1 : undefined}>
          <SessionDone
            message={doneMessage}
            announce={wasReady && !folded}
            front={front}
            onSeeAll={openList}
            onUndo={wasReady ? undo : null}
            next={doneNext}
            streak={doneStreak}
            page={page}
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
            onOpenList={openList}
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
      <PanePair
        narrow={NARROW.START}
        start={
          <View style={styles.look}>
            {/* The sun dims behind the reader's column, in whichever pane holds it. */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <SkyOccluder column style={styles.look} testID={SESSION_READER_PART.SKY}>
                {null}
              </SkyOccluder>
            </View>
            <Animated.View
              key={lookId}
              style={styles.look}
              entering={switched && !reduceMotion ? LOOK_FADE : undefined}>
              {body()}
            </Animated.View>
          </View>
        }
        end={
          hasList ? (
            // Its own scroll: the screen's status-bar fade and the tab bar stay with the screen.
            <ScrollView
              key={listKey}
              ref={listView}
              testID={SESSION_READER_PART.LIST}
              onScrollEndDrag={keepPlace}
              onMomentumScrollEnd={keepPlace}
              onContentSizeChange={restorePlace}>
              <ReaderColumn paddingTop="$3" paddingBottom="$4">
                <SkyOccluder>
                  <VStack gap="$2">
                    <View accessible accessibilityRole="header">
                      <SessionListTitle title={title} />
                    </View>
                    <SessionList {...list} onRowLayout={measureRow} />
                  </VStack>
                </SkyOccluder>
              </ReaderColumn>
            </ScrollView>
          ) : null
        }
      />
      <SessionListSheet
        {...list}
        open={listOpen && !beside}
        title={title}
        onClose={() => setListOpen(false)}
      />
    </VStack>
  );
};

const styles = StyleSheet.create({ look: { flex: 1 } });
