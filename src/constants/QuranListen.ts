import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";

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
} as const;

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
} as const;

/** Why a surah could not play: the connection, or a saved file that won't open. */
export const QURAN_PLAY_ERROR = {
  STREAM: "stream",
  DOWNLOAD: "download",
} as const;

/** The speeds the player offers for Quran audio; the voice keeps its pitch. */
export const QURAN_PLAYBACK_RATES = [0.75, AUDIO_NORMAL_RATE, 1.25, 1.5] as const;
