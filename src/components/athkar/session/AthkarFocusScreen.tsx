import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useIsFocused, useRouter } from "expo-router";
import { X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import AudioOnboarding from "@/components/athkar/AudioOnboarding";
import { FocusAudioButton } from "@/components/athkar/session/FocusAudioButton";
import { FocusControl } from "@/components/athkar/session/FocusControl";
import { focusColumn } from "@/components/athkar/session/FocusStage";
import { SessionDone } from "@/components/athkar/session/SessionDone";
import { SessionListSheet } from "@/components/athkar/session/SessionListSheet";
import { Box } from "@/components/ui/box";
import { OffFold } from "@/components/ui/off-fold";
import { TopChrome } from "@/components/ui/top-chrome";
import { spaceWidth } from "@/components/ui/screen-content";
import { ClaimSkyBodies } from "@/components/ui/sky-background/bodies";
import { StatePanel } from "@/components/ui/state-panel";
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { type StepDirection } from "@/constants/AthkarFocus";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  SESSION_SOURCE,
  SESSION_STATUS,
  type CollectionSource,
  type SessionSource,
} from "@/constants/AthkarSession";
import { useAthkarDayLoad } from "@/hooks/useAthkarDayLoad";
import { useFocusAwake } from "@/hooks/useFocusAwake";
import { useAthkarLarge } from "@/hooks/useAthkarLarge";
import { useAthkarLook } from "@/hooks/useAthkarLook";
import { useAthkarSession, type AthkarSession, type SessionLoad } from "@/hooks/useAthkarSession";
import {
  useCustomPort,
  useDailyPort,
  useHisnPort,
  type CollectionPort,
} from "@/hooks/useAthkarSessionPort";
import { useCollectionTitle } from "@/hooks/useCollectionTitle";
import { useSessionDonePage } from "@/hooks/useSessionDonePage";
import { useStartAthkarAudio } from "@/hooks/useStartAthkarAudio";
import { athkarPlayer } from "@/services/athkar-player";
import { useAthkarStore } from "@/stores/athkar";
import { PLAYER_STATE } from "@/types/athkar-audio";
import { DAILY_SOURCE } from "@/utils/athkarSessionSource";
import { useAthkarNextLine } from "@/hooks/useAthkarNextLine";
import { type StreakRun, useAthkarStreakRun } from "@/hooks/useAthkarStreakRun";

/** Test ids for the screen's states and parts. */
export const ATHKAR_FOCUS_SCREEN_PART = {
  /** The frame every state draws in; any touch on it counts as use. */
  FRAME: "athkar-focus-frame",
  LOADING: "athkar-focus-loading",
  NO_AUDIO: "athkar-focus-no-audio",
} as const;

/** A state with no dhikr to touch: its content under the close control. */
const Plain = ({ close, children }: { close: ReactNode; children: ReactNode }) => {
  const large = useAthkarLarge();
  return (
    <OffFold>
      {/* The dhikr's own row, so the way out stays put as a session ends. */}
      <Box paddingHorizontal="$3.5" {...focusColumn(large)}>
        <TopChrome justifyContent="flex-end">{close}</TopChrome>
      </Box>
      <Box flex={1} justifyContent="center" paddingHorizontal="$3.5" {...focusColumn(null)}>
        {children}
      </Box>
    </OffFold>
  );
};

type StageProps = {
  session: AthkarSession;
  /** The session's name, shown at the top. */
  title: string;
  /** Said and shown when every dhikr is finished. */
  doneMessage: string;
  /** When the other period starts, under the finished card. */
  doneNext?: string;
  /** The run, once the day shown has both sessions; absent for a collection. */
  doneStreak?: StreakRun;
  /** The morning or evening session, not a collection. */
  daily?: boolean;
  /** Shown once the load ends with no session. */
  load: SessionLoad;
  onStep: (by: StepDirection) => void;
  /** The session's own recitation is playing. */
  playing: boolean;
  /** The audio control, or a blank of its size that keeps the title centred. */
  audio: ReactNode;
  children?: ReactNode;
};

/** Focus over a session, whatever its source: its states under the close control. */
const FocusScreen = ({
  session,
  title,
  doneMessage,
  doneNext,
  doneStreak,
  daily = false,
  load,
  onStep,
  playing,
  audio,
  children,
}: StageProps) => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const look = useAthkarLook();
  const { status, current } = session;
  const hintSeen = useAthkarStore((s) => s.focusHintSeen);
  const markHintSeen = useAthkarStore((s) => s.markFocusHintSeen);
  const front = useIsFocused();
  const touched = useFocusAwake({
    ready: front && status === SESSION_STATUS.READY,
    playing,
    activity: `${session.index}:${current?.count}`,
  });

  // A session that ends here is said aloud; focus reads one opened finished.
  const [wasReady, setWasReady] = useState(false);
  if (status === SESSION_STATUS.READY && !wasReady) setWasReady(true);
  // Leaving the screen ends the undo.
  if (wasReady && !front && status === SESSION_STATUS.DONE) setWasReady(false);
  // Finishing here, with or without a move, has used what the hint shows.
  const finishedHere = wasReady && status === SESSION_STATUS.DONE;
  const leave = () => router.back();
  const { page, undo } = useSessionDonePage({
    session,
    finishedHere: finishedHere && front,
    daily,
    path: `/${BACK_DESTINATION.ATHKAR_FOCUS.route}`,
    onClose: leave,
  });
  const [listOpen, setListOpen] = useState(false);
  // The list shuts with the state it reads, and stays shut when it returns.
  if (listOpen && status !== SESSION_STATUS.DONE) setListOpen(false);
  useEffect(() => {
    if (finishedHere && !hintSeen) markHintSeen();
  }, [finishedHere, hintSeen, markHintSeen]);

  const close = (
    <FocusControl icon={X} accessibilityLabel={t("a11y.athkar.focus.close")} onPress={leave} />
  );

  const body = () => {
    if (status === SESSION_STATUS.DONE) {
      return (
        <Plain close={close}>
          <SessionDone
            message={doneMessage}
            announce={wasReady}
            front={front}
            onSeeAll={() => setListOpen(true)}
            onUndo={finishedHere ? undo : null}
            next={doneNext}
            streak={doneStreak}
            page={page}
          />
        </Plain>
      );
    }
    if (status === SESSION_STATUS.READY && current) {
      return (
        <look.Focus
          session={session}
          period={title}
          hintSeen={hintSeen}
          onHintSeen={markHintSeen}
          onStep={onStep}
          close={close}
          audio={audio}
        />
      );
    }
    if (load.settled) {
      return (
        <Plain close={close}>
          <StatePanel
            title={t("athkar.session.loadError.title")}
            body={t("athkar.session.loadError.body")}
            action={load.retry && { label: t("common.retry"), onPress: load.retry }}
          />
        </Plain>
      );
    }
    return (
      <Plain close={close}>
        <Box
          testID={ATHKAR_FOCUS_SCREEN_PART.LOADING}
          flex={1}
          accessible
          accessibilityLabel={t("athkar.loading.initializing")}
        />
      </Plain>
    );
  };

  const Ground = look.FocusGround ?? Fragment;
  return (
    <Ground>
      {/* Focus draws its own count; the sky's sun and moon stay out. */}
      <ClaimSkyBodies />
      <Box
        testID={ATHKAR_FOCUS_SCREEN_PART.FRAME}
        flex={1}
        // Sideways, a foldable has no top inset to hold the buttons off the edge.
        paddingTop={Math.max(insets.top, spaceWidth("$3.5"))}
        paddingBottom={insets.bottom}
        onTouchStart={touched}>
        {body()}
        {children}
      </Box>
      {/* Read only: Focus lists a session only once it is finished. */}
      <SessionListSheet
        open={listOpen}
        title={title}
        items={session.items}
        counts={session.counts}
        index={session.index}
        onClose={() => setListOpen(false)}
      />
    </Ground>
  );
};

/** Focus on the morning or evening session, with its audio. */
const DailyFocus = () => {
  const { t } = useTranslation();
  const session = useAthkarSession(useDailyPort());
  const day = useAthkarDayLoad();
  const audio = useStartAthkarAudio();
  const type = useAthkarStore((s) => s.currentType);
  const playerState = useAthkarStore((s) => s.playerState);
  const { current } = session;

  const done = session.status === SESSION_STATUS.DONE;
  const playing = playerState !== PLAYER_STATE.IDLE;
  useEffect(() => {
    if (done && playing) void athkarPlayer.stop();
  }, [done, playing]);

  const morning = type === ATHKAR_TYPE.MORNING;
  const doneNext = useAthkarNextLine(type);
  const doneStreak = useAthkarStreakRun();
  const period = t(morning ? "athkar.morning" : "athkar.evening");

  // Playing audio owns the place: the player moves to the dhikr beside it.
  const step = (by: StepDirection) => {
    if (playerState !== PLAYER_STATE.PLAYING) return session.step(by);
    const beside = session.index === null ? undefined : session.items[session.index + by];
    if (beside) void athkarPlayer.jumpTo(beside.id);
  };

  return (
    <FocusScreen
      session={session}
      title={period}
      doneMessage={t("athkar.session.done", { type: period })}
      doneNext={doneNext}
      doneStreak={doneStreak}
      daily
      load={day}
      onStep={step}
      playing={playerState === PLAYER_STATE.PLAYING}
      audio={
        <FocusAudioButton
          state={playerState}
          onPress={() => {
            if (playerState === PLAYER_STATE.PLAYING) void athkarPlayer.pause();
            else if (current) audio.start(current.item.id);
          }}
        />
      }>
      <AudioOnboarding isOpen={audio.onboardingOpen} onClose={audio.closeOnboarding} />
    </FocusScreen>
  );
};

/** Focus on a collection. One that is gone, once its store has loaded, cannot load. */
const CollectionFocus = ({ source, port }: { source: CollectionSource; port: CollectionPort }) => {
  const { t } = useTranslation();
  const title = useCollectionTitle(source);
  const session = useAthkarSession({ ...port, ready: port.ready && title !== null });
  const gone = port.ready && title === null;
  return (
    <FocusScreen
      session={session}
      title={title ?? ""}
      doneMessage={t("athkar.session.collectionDone")}
      load={gone ? { settled: true } : port.load}
      onStep={session.step}
      playing={false}
      audio={<Box testID={ATHKAR_FOCUS_SCREEN_PART.NO_AUDIO} width="$target" height="$target" />}
    />
  );
};

const HisnFocus = ({ categoryId }: { categoryId: number }) => {
  const port = useHisnPort(categoryId);
  return <CollectionFocus source={{ kind: SESSION_SOURCE.HISN, categoryId }} port={port} />;
};

const CustomFocus = ({ groupId }: { groupId: number }) => {
  const port = useCustomPort(groupId);
  return <CollectionFocus source={{ kind: SESSION_SOURCE.CUSTOM, groupId }} port={port} />;
};

type AthkarFocusScreenProps = {
  /** The session Focus opens on; the daily one when none is named. */
  source?: SessionSource;
};

/** Focus mode: a session's current dhikr alone, counted by touch. */
export const AthkarFocusScreen = ({ source = DAILY_SOURCE }: AthkarFocusScreenProps) => {
  switch (source.kind) {
    case SESSION_SOURCE.DAILY:
      return <DailyFocus />;
    case SESSION_SOURCE.HISN:
      return <HisnFocus categoryId={source.categoryId} />;
    case SESSION_SOURCE.CUSTOM:
      return <CustomFocus groupId={source.groupId} />;
  }
};
