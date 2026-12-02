/** Where one surah's download stands for the chosen recitation. */
export const SURAH_DOWNLOAD_STATE = {
  NONE: "none",
  DOWNLOADING: "downloading",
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
} as const;

/** The style most reciters record in, named only when it tells them apart. */
export const MURATTAL_STYLE = "murattal";

/** The sheet closes this long after a pick, so the check is seen to move. */
export const RECITER_PICK_CLOSE_MS = 160;

/** The playing row's tint fades in over this long. */
export const PLAYING_TINT_FADE_MS = 160;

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
} as const;
