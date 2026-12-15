import { AUDIO_NORMAL_RATE, AUDIO_PROGRESS_TICK } from "@/constants/AudioEngine";

/** Where one surah's download stands for the chosen recitation. */
export const SURAH_DOWNLOAD_STATE = {
  NONE: "none",
  DOWNLOADING: "downloading",
  /** In the queue behind another transfer. */
  WAITING: "waiting",
  /** In the queue, held until the phone is off mobile data. */
  WAITING_WIFI: "waitingWifi",
  /** The last transfer failed; a retry continues from its resume point. */
  FAILED: "failed",
  /** An interrupted transfer that kept its resume point. */
  PAUSED: "paused",
  DONE: "done",
} as const;
export type SurahDownloadState = (typeof SURAH_DOWNLOAD_STATE)[keyof typeof SURAH_DOWNLOAD_STATE];

/** Where the landing's surah list stands. */
export const SURAH_LIST_STATUS = {
  LOADING: "loading",
  /** The recitation could not be read, so sizes and downloads are unknown. */
  FAILED: "failed",
  READY: "ready",
} as const;
export type SurahListStatus = (typeof SURAH_LIST_STATUS)[keyof typeof SURAH_LIST_STATUS];

/** Sizes the listening pages draw that no space token holds. */
export const QURAN_LISTEN_SIZE = {
  ROW_MIN_HEIGHT: 68,
  MEDALLION: 40,
  /** Each of the medallion's two squares; one is turned 45 degrees. */
  MEDALLION_SQUARE: 23,
  MEDALLION_STROKE: 1.25,
  RECITER_MIN_HEIGHT: 60,
  RECITER_MARK: 40,
  /** The playing row's bar at its start edge. */
  EDGE_BAR: 3,
  /** A long-press action row. */
  ACTION_MIN_HEIGHT: 52,
  CONTROL_BORDER: 1.5,
  /** A reciter's mark in the reciter sheet. */
  SHEET_MARK: 40,
  /** A row in Downloads, shorter than the landing's. */
  DOWNLOAD_ROW_MIN_HEIGHT: 60,
  /** A voice's mark beside its heading in Downloads. */
  VOICE_MARK: 32,
  CONTINUE_MIN_HEIGHT: 80,
  /** The Continue card's play mark; the whole card is the control. */
  CONTINUE_PLAY: 48,
  /** A row in Saved and recent. */
  SAVED_ROW_MIN_HEIGHT: 64,
} as const;

/** A step to the next or previous surah. */
export const SURAH_STEP = { NEXT: 1, PREVIOUS: -1 } as const;
export type SurahStep = (typeof SURAH_STEP)[keyof typeof SURAH_STEP];

/** The style most reciters record in, named only when it tells them apart. */
export const MURATTAL_STYLE = "murattal";

/** The sheet closes this long after a pick, so the check is seen to move. */
export const RECITER_PICK_CLOSE_MS = 160;

/** The playing row's tint fades in over this long. */
export const PLAYING_TINT_FADE_MS = 160;

/** The screen-reader actions on a Listen row, by their native names. */
export const QURAN_LISTEN_ROW_ACTION = {
  ACTIONS: "longpress",
  PLAY: "play",
  DOWNLOAD: "download",
  DELETE: "delete",
  REMOVE: "remove",
} as const;

export type QuranListenRowAction =
  (typeof QURAN_LISTEN_ROW_ACTION)[keyof typeof QURAN_LISTEN_ROW_ACTION];

/** Rows the loading list draws before the recitation arrives. */
export const SKELETON_ROWS = 8;

export const QURAN_LISTEN_TEST_ID = {
  LIST: "quran-listen-list",
  RECITER: "quran-listen-reciter",
  FILTER: "quran-listen-on-device",
  OFFLINE: "quran-listen-offline",
  SKELETON: "quran-listen-skeleton",
  EMPTY: "quran-listen-empty",
  ROW: "quran-listen-row",
  ROW_STATE: "quran-listen-row-state",
  DOWNLOAD: "quran-listen-download",
  ON_DEVICE_MARK: "quran-listen-on-device-mark",
  EDGE_BAR: "quran-listen-edge-bar",
  ACTIONS: "quran-listen-actions",
  RECITER_SHEET: "quran-listen-reciter-sheet",
  RECITER_OPTION: "quran-listen-reciter-option",
  STYLE_CHIP: "quran-listen-style-chip",
  FIRST_VISIT: "quran-listen-first-visit",
  DOWNLOAD_ALL: "quran-listen-download-all",
  CONTINUE: "quran-listen-continue",
  CONTINUE_TIME: "quran-listen-continue-time",
  SAVED_SHEET: "quran-listen-saved-sheet",
  SAVED_LATER: "quran-listen-saved-later",
  SAVED_RECENT: "quran-listen-saved-recent",
  SAVED_ADD: "quran-listen-saved-add",
  SAVED_LOADING: "quran-listen-saved-loading",
} as const;

/** The pages of Saved and recent: the list, and the surahs to add to it. */
export const SAVED_SHEET_PAGE = { LIST: "list", ADD: "add" } as const;
export type SavedSheetPage = (typeof SAVED_SHEET_PAGE)[keyof typeof SAVED_SHEET_PAGE];

/** Why a surah could not play: the connection, or a saved file that won't open. */
export const QURAN_PLAY_ERROR = {
  STREAM: "stream",
  DOWNLOAD: "download",
} as const;

/** The speeds the player offers for Quran audio; the voice keeps its pitch. */
export const QURAN_PLAYBACK_RATES = [0.75, AUDIO_NORMAL_RATE, 1.25, 1.5] as const;

/** When a track that moved on was heard, in seconds of its audio. */
export const QURAN_HEARD = {
  /** A clock past this, or this long playing, shows the track sounded. */
  FROM: AUDIO_PROGRESS_TICK.TICK / 2,
  /** A track shorter than FROM is heard once this share of it played. */
  MOST: 0.8,
  /** With no sample to give its length, the least the shortest ayah file plays. */
  SHORTEST: 0.25,
  /** A track this long gets a sample past FROM before it ends, at any speed. */
  CLOCKED_FROM:
    Math.max(...QURAN_PLAYBACK_RATES) *
    AUDIO_PROGRESS_TICK.TICK *
    AUDIO_PROGRESS_TICK.END_SLACK_TICKS,
} as const;

/** Where a recently played surah stands: stopped part-way, or played to its end. */
export const PLACE_STATE = {
  STOPPED: "stopped",
  FINISHED: "finished",
} as const;
export type PlaceState = (typeof PLACE_STATE)[keyof typeof PLACE_STATE];

/** The saved record of recently played surahs. */
export const LISTEN_PLACE_STORE = {
  NAME: "quran-listen-place",
  VERSION: 1,
} as const;

/** The saved record of surahs kept for later, each in its voice. */
export const LISTEN_SAVED_STORE = {
  NAME: "quran-listen-saved",
  VERSION: 0,
} as const;

/** How the recently played surahs are kept; times in seconds. */
export const LISTEN_PLACE = {
  /** How many recently played surahs are kept. */
  RECENT_MAX: 10,
  /** A surah played for less than this joins the recent list only later. */
  MIN_POSITION: 10,
  /** While playing, the place is saved after it moves this far. */
  SAVE_EVERY: 5,
  /** Stopped this close to its end, a surah counts as finished. */
  END_SLACK: 15,
  /** Samples dropped while a resume's seek lands, before the player's own position counts. */
  SEEK_SAMPLES: 5,
  /** A surah resumed this close to its place counts as there. */
  SEEK_SLACK: 2,
} as const;
