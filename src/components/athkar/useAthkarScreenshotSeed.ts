import { useEffect, useRef } from "react";

// Stores
import { useAthkarStore } from "@/stores/athkar";
import { useAthkarAudioStore } from "@/stores/athkar-audio";

// Screenshot mode
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useScreenshotStore } from "@/stores/screenshotStore";

// Constants
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { PLAYBACK_MODE } from "@/constants/AthkarAudio";
import { DEFAULT_ATHKAR_DATA } from "@/constants/AthkarData";
import { PLAYER_STATE, type PlayerState } from "@/types/athkar-audio";

// Types
import type { Athkar, AthkarProgress, AthkarState, Streak } from "@/types/athkar";

// Builds the morning list the same way useInitializeAthkar does (id =
// `${order}-morning`) so the focus reader/player ids stay consistent with
// production. The athkar-focus route is reachable via deep link without the
// landing screen ever mounting, so its morning list can be empty.
function buildMorningList(): Athkar[] {
  const list: Athkar[] = [];
  for (const athkar of DEFAULT_ATHKAR_DATA) {
    if (athkar.id === "26" && athkar.count === 10) continue;
    if (athkar.type === ATHKAR_TYPE.MORNING || athkar.type === ATHKAR_TYPE.ALL) {
      list.push({ ...athkar, id: `${athkar.order}-morning` });
    }
  }
  return list;
}

// Moves the dhikr with this `athkar.items` key to `at`, where the session opens;
// null when the list has no such dhikr.
const openOn = (list: Athkar[], key: string, at: number): Athkar[] | null => {
  const text = `athkar.items.${key}`;
  const moved = list.find((item) => item.text === text);
  if (moved === undefined) return null;
  const rest = list.filter((item) => item !== moved);
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
};

// Timed re-applies that let the focus reader's seed outlast its async setup.
const REASSERT_DELAYS_MS = [0, 350, 900, 1600] as const;

/** A believable streak for the landing screenshot. */
const SEEDED_STREAK: Streak = {
  currentStreak: 7,
  longestStreak: 30,
  lastCompletedDate: null,
  isPaused: false,
  toleranceDays: 0,
};

// Done items carry their full count, which the reader's marks compare against.
const buildSeededProgress = (
  list: Athkar[],
  completed: number,
  counted?: number
): AthkarProgress[] =>
  list.map(({ id: athkarId, count }, index) => {
    if (index === completed && counted !== undefined) {
      return { athkarId, currentCount: counted, totalCount: count, completed: false };
    }
    const isDone = index < completed;
    return { athkarId, currentCount: isDone ? count : 0, totalCount: count, completed: isDone };
  });

/**
 * Seeds the athkar landing screen for App Store screenshots: forces the seeded
 * period, trims that period's list to `total` items, and marks
 * `completed` of them done so the progress bar reads completed/total. Also seeds
 * a believable streak. Returns the period to display so the tab UI can sync.
 */
export function useAthkarLandingScreenshotSeed(): "morning" | "evening" | null {
  const seed = useScreenshotSeed("athkar");

  useEffect(() => {
    if (!seed) return;

    const period = seed.period === "evening" ? ATHKAR_TYPE.EVENING : ATHKAR_TYPE.MORNING;
    const total = Math.max(1, seed.progress.total);
    const completed = Math.max(0, Math.min(seed.progress.completed, total));

    const listKey = period === ATHKAR_TYPE.EVENING ? "eveningAthkarList" : "morningAthkarList";
    let held: { list: Athkar[]; currentProgress: AthkarProgress[] } | null = null;
    let failed = false;

    const apply = () => {
      const full = useAthkarStore.getState()[listKey];
      if (failed || full.length === 0) return;

      // Trim the displayed list to `total` so completed/total maps cleanly to
      // the streak card percentage (completed / displayed list length).
      const ordered = seed.first ? openOn(full, seed.first, completed) : full;
      if (ordered === null) {
        // Another dhikr would be captured as a success: the shot never reads ready.
        failed = true;
        console.error(`[screenshot] no dhikr "${seed.first}" in the ${period} list`);
        useScreenshotStore.getState().reset();
        return;
      }
      const trimmed = ordered.slice(0, Math.min(total, ordered.length));
      const seededProgress = buildSeededProgress(trimmed, completed, seed.counted);
      held = { list: trimmed, currentProgress: seededProgress };

      useAthkarStore.setState({
        [listKey]: trimmed,
        currentProgress: seededProgress,
        ...(seed.first ? { currentAthkarIndex: completed } : {}),
        currentType: period,
        todayCompleted: { morning: false, evening: false },
        streak: SEEDED_STREAK,
      });
    };

    const drifted = (state: AthkarState) =>
      held === null ||
      state[listKey] !== held.list ||
      state.currentProgress !== held.currentProgress ||
      state.streak !== SEEDED_STREAK ||
      state.currentType !== period;

    apply();
    // The session reloads progress and streak from the database after mount.
    return useAthkarStore.subscribe((state) => {
      if (drifted(state)) apply();
    });
  }, [seed]);

  if (!seed) return null;
  return seed.period;
}

/**
 * Seeds athkar-focus for screenshots: the morning list on the seeded dhikr,
 * its count part way if asked, and the audio paused or playing in the store.
 */
export function useAthkarFocusScreenshotSeed(): boolean {
  const seed = useScreenshotSeed("athkar-with-audio");
  const morningAthkarList = useAthkarStore((s) => s.morningAthkarList);
  const releasedSeed = useRef<typeof seed>(null);

  useEffect(() => {
    if (releasedSeed.current === seed) return;
    releasedSeed.current = null;
    if (!seed) return;

    if (useAthkarStore.getState().loadingAthkarId !== null) {
      releasedSeed.current = seed;
      return;
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    // Shown playing, no audio starts: the control draws from the store.
    const playerState: PlayerState = seed.playing ? PLAYER_STATE.PLAYING : PLAYER_STATE.PAUSED;
    let held: { progress: AthkarProgress[] | null; index: number } | null = null;

    const apply = () => {
      const state = useAthkarStore.getState();
      let list = state.morningAthkarList;
      if (list.length === 0) {
        list = buildMorningList();
        useAthkarStore.setState({ morningAthkarList: list });
      }
      if (list.length === 0) return;

      const trackIndex = Math.min(seed.trackIndex, list.length - 1);
      const currentAthkar = list[trackIndex];
      const progress =
        seed.counted === undefined ? null : buildSeededProgress(list, trackIndex, seed.counted);
      held = { progress, index: trackIndex };

      useAthkarStore.setState({
        currentType: ATHKAR_TYPE.MORNING,
        currentAthkarIndex: trackIndex,
        lastMorningIndex: trackIndex,
        playerState,
        currentAthkarId: currentAthkar.id,
        currentThikrId: currentAthkar.id,
        repeatProgress: { current: 1, total: 3 },
        sessionProgress: { current: trackIndex + 1, total: list.length },
        ...(progress ? { currentProgress: progress } : {}),
      });

      useAthkarAudioStore.setState({
        playbackMode: PLAYBACK_MODE.MANUAL,
        selectedReciterId: "screenshot-reciter",
        onboardingCompleted: true,
        duration: seed.totalSeconds,
        position: seed.pausedAtSeconds,
      });
    };

    const drifted = (state: AthkarState) =>
      held !== null &&
      (state.playerState !== playerState ||
        state.currentAthkarIndex !== held.index ||
        (held.progress !== null && state.currentProgress !== held.progress));

    REASSERT_DELAYS_MS.forEach((delay) => {
      timers.push(setTimeout(apply, delay));
    });
    const clearTimers = () => timers.forEach(clearTimeout);
    const unsubscribe = useAthkarStore.subscribe((state) => {
      if (state.loadingAthkarId !== null) {
        releasedSeed.current = seed;
        clearTimers();
        unsubscribe();
        return;
      }
      // The session reloads progress from the database after mount.
      if (drifted(state)) apply();
    });

    return () => {
      clearTimers();
      unsubscribe();
    };
  }, [seed, morningAthkarList.length]);

  return seed !== null;
}
