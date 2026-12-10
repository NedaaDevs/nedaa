import { ATHKAR_TYPE, type AthkarGroupOrder } from "@/constants/Athkar";
import type { AthkarLookId } from "@/constants/AthkarLook";
import type { PlayerState } from "@/types/athkar-audio";

export type AthkarType = (typeof ATHKAR_TYPE)[keyof typeof ATHKAR_TYPE];

export type AthkarGroupInfo = {
  texts: string[];
  audioIds: string[];
  itemsPerRound: number;
};

export type Athkar = {
  id: string; //  "1-morning", "1-evening"
  title: string;
  text: string;
  count: number;
  type: AthkarType;
  order: number;
  group?: AthkarGroupInfo;
};

export type AthkarProgress = {
  athkarId: string;
  currentCount: number;
  totalCount: number;
  completed: boolean;
};

export type Streak = {
  currentStreak: number;
  longestStreak: number;
  lastCompletedDate: string | null;
  isPaused: boolean;
  toleranceDays: number;
};

// State
export type AthkarState = {
  morningAthkarList: Athkar[];
  eveningAthkarList: Athkar[];
  currentProgress: AthkarProgress[];
  streak: Streak;
  currentAthkarIndex: number;
  /** A finished dhikr is held on screen before the next one opens. Taps do not count. */
  advancePending: boolean;
  /** Counts the session's own moves to the next dhikr; a move by hand leaves it. */
  advanceArrivals: number;
  /** The day the counts in memory belong to; null before the first load. */
  progressDay: number | null;
  lastMorningIndex: number;
  lastEveningIndex: number;
  currentType: Exclude<AthkarType, "all">;
  shortVersion: boolean;
  /** The Focus gesture marks have been shown and touched away. */
  focusHintSeen: boolean;
  todayCompleted: {
    morning: boolean;
    evening: boolean;
  };
  settings: {
    autoMoveToNext: boolean;
    showStreak: boolean;
    showTranslation: boolean;
    /** The look a person chose for the reader; null until they choose. */
    look: AthkarLookId | null;
    /** Which text each count of a grouped dhikr shows. */
    groupOrder: AthkarGroupOrder;
  };

  // Audio playback state (merged from athkar-audio store for atomic updates)
  playerState: PlayerState;
  // The athkar whose play button was just pressed, while its queue builds — lets
  // the tapped list card show its own loading spinner before playback binds.
  loadingAthkarId: string | null;
  /** The silence between two athkar, which shows as loading but says nothing. */
  smartPausing: boolean;
  currentAthkarId: string | null;
  currentThikrId: string | null;
  repeatProgress: { current: number; total: number };
  sessionProgress: { current: number; total: number };
  groupProgress: {
    groupIndex: number;
    itemsPerRound: number;
    /** The shown text's turn of its turns, from 1; by round, the round. */
    round: number;
    totalRounds: number;
    count: number;
    totalCount: number;
  } | null;
};

export type TrackTransitionParams = {
  previousAthkarId: string | null;
  newAthkarId: string;
  newThikrId: string;
  repeatProgress: { current: number; total: number };
  sessionProgress: { current: number; total: number };
  newIndex: number;
};

// Actions
export type AthkarActions = {
  // Audio state (sole writer: player singleton)
  setPlayerState: (state: PlayerState) => void;
  setLoadingAthkarId: (id: string | null) => void;
  setSmartPausing: (smartPausing: boolean) => void;
  setCurrentTrack: (thikrId: string | null, athkarId: string | null) => void;
  setRepeatProgress: (progress: { current: number; total: number }) => void;
  setSessionProgress: (progress: { current: number; total: number }) => void;
  setGroupProgress: (progress: AthkarState["groupProgress"]) => void;
  transitionTrack: (params: TrackTransitionParams) => void;
  resetPlaybackState: () => void;

  // Synchronous
  setMorningAthkarList: (list: Athkar[]) => void;
  setEveningAthkarList: (list: Athkar[]) => void;
  incrementCount: (athkarId: string, skipAutoMove?: boolean) => void;
  incrementCountBy: (athkarId: string, by: number) => void;
  /** With `day`, an undo for that day only: on another it does nothing. */
  decrementCount: (athkarId: string, day?: number) => void;
  markFocusHintSeen: () => void;
  setLook: (look: AthkarLookId) => void;
  setGroupOrder: (groupOrder: AthkarGroupOrder) => void;
  findOptimalAthkarIndex: (type: Exclude<AthkarType, "all">) => number;
  moveToNext: () => void;
  moveToPrevious: () => void;
  setCurrentAthkarIndex: (index: number) => void;
  /** Moves to a dhikr of the current period. An index outside the list changes nothing. */
  jumpToIndex: (index: number) => void;
  setCurrentType: (type: Exclude<AthkarType, "all">) => void;
  toggleAutoMove: () => void;
  toggleShowStreak: () => void;
  toggleShowTranslation: () => void;
  toggleShortVersion: () => void;
  updateLastIndex: (type: Exclude<AthkarType, "all">, index: number) => void;
  getLastIndex: (type: Exclude<AthkarType, "all">) => number;

  // Asynchronous
  initializeStore: () => Promise<void>;
  /** Loads `day`'s counts; by default the day in memory, or today's when none is. */
  initializeTodayData: (day?: number) => Promise<void>;
  /** Loads the new day's counts when the day has changed since the last load. */
  syncDay: () => Promise<void>;
  /** Writes the pending counts at once, for when the app or the screen goes away. */
  flushCounts: () => Promise<void>;
  updateAthkarLists: (morningList: Athkar[], eveningList: Athkar[]) => Promise<void>;
  initializeSession: (type: Exclude<AthkarType, "all">) => Promise<void>;
  loadTodayProgress: (day?: number) => Promise<void>;
  checkAndUpdateSessionCompletion: (athkarId: string) => Promise<void>;
  pauseStreak: () => Promise<void>;
  resumeStreak: () => Promise<void>;
  updateToleranceDays: (days: number) => Promise<void>;
  resetProgress: () => Promise<void>;
  reloadStreakFromDB: () => Promise<void>;
  validateDailyStreak: () => Promise<void>;
  cleanUpOldData: () => Promise<void>;
};

// Custom Athkar
export type CustomAthkarGroup = {
  id: number;
  title: string;
  sortOrder: number;
};

export type CustomAthkarItem = {
  id: number;
  groupId: number;
  arabicText: string;
  userCount: number;
  sortOrder: number;
};

export type CustomAthkarProgress = {
  customItemId: number;
  currentCount: number;
  totalCount: number;
  completed: boolean;
};

export type CustomAthkarItemDraft = {
  /** The stored row this draft edits; absent for a new row. */
  id?: number;
  arabicText: string;
  userCount: number;
};
