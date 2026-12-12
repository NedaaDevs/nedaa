import { AppLocale } from "@/enums/app";

/** Settings screens a shot opens as they are: they read no seed. */
export const STATIC_SCREENSHOT_SCREENS = [
  "settings",
  "settings-appearance",
  "settings-language",
  "settings-text-size",
  "settings-hijri",
  "settings-privacy",
] as const;

/** Every screen a screenshot deep link can open. */
export const SCREENSHOT_SCREENS = [
  "prayer-times",
  "reliable-alarms",
  "alarm-challenge",
  "athkar",
  "qibla",
  "qada",
  "quran",
  "athkar-with-audio",
  "tools",
  "umrah",
  "quran-listening",
  "hijri-calendar",
  ...STATIC_SCREENSHOT_SCREENS,
] as const;

export type ScreenshotScreenKey = (typeof SCREENSHOT_SCREENS)[number];

/** The screens a shot opens on a ringing alarm. */
export const ALARM_SCREENSHOT_SCREENS: ReadonlySet<ScreenshotScreenKey> = new Set([
  "reliable-alarms",
  "alarm-challenge",
]);

export type StaticScreenshotScreenKey = (typeof STATIC_SCREENSHOT_SCREENS)[number];

/** A shot opens in any locale the app ships. */
export const SCREENSHOT_LOCALES: readonly AppLocale[] = Object.values(AppLocale);

export type ScreenshotLocale = AppLocale;

export const SCREENSHOT_THEMES = ["light", "dark"] as const;

export type ScreenshotTheme = (typeof SCREENSHOT_THEMES)[number];

/** The documents-folder file that tells the capture tool a shot is ready. */
export const SCREENSHOT_READY_FILE = "screenshot-ready.json";

/** The same signal as a log line, for a tool that reads the device log. */
export const SCREENSHOT_READY_LOG = "[screenshot-ready]";

/** The iOS launch argument that carries the shot in place of a deep link. */
export const SCREENSHOT_LAUNCH_ARGUMENT = "NedaaScreenshotURL";

/** A capture's token: letters, digits and dashes. */
export const SCREENSHOT_TOKEN_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/** The alarm route's `task` param: a shot opens the task with no press. */
export const SCREENSHOT_ALARM_TASK = { OPEN: "open" } as const;

/** Where a shot stands, as the ready file reports it. */
export const SCREENSHOT_STAGE = {
  READY: "ready",
  STEPS_DONE: "steps-done",
  STEPS_FAILED: "steps-failed",
} as const;

export type ScreenshotStage = (typeof SCREENSHOT_STAGE)[keyof typeof SCREENSHOT_STAGE];

/** A city a shot can be set in. */
export const SCREENSHOT_PLACE = {
  MAKKAH: "makkah",
  ISTANBUL: "istanbul",
  LONDON: "london",
  KUALA_LUMPUR: "kuala-lumpur",
  KARACHI: "karachi",
} as const;

export type ScreenshotPlace = (typeof SCREENSHOT_PLACE)[keyof typeof SCREENSHOT_PLACE];

/** A day a set of shots shares: one city, one date, one clock. */
export const SCREENSHOT_SCENARIO = {
  ORDINARY_DAY: "ordinary-day",
  RAMADAN_DAY: "ramadan-day",
  DHUL_HIJJAH_DAY: "dhul-hijjah-day",
  // The real day and clock: home-screen widgets can read no other.
  TODAY: "today",
  // One city per language, by day with Asr next and by night with Isha next.
  LONDON_DAY: "london-day",
  LONDON_NIGHT: "london-night",
  MAKKAH_DAY: "makkah-day",
  MAKKAH_NIGHT: "makkah-night",
  KUALA_LUMPUR_DAY: "kuala-lumpur-day",
  KUALA_LUMPUR_NIGHT: "kuala-lumpur-night",
  KARACHI_DAY: "karachi-day",
  KARACHI_NIGHT: "karachi-night",
} as const;

export type ScreenshotScenario = (typeof SCREENSHOT_SCENARIO)[keyof typeof SCREENSHOT_SCENARIO];

export const ATHKAR_PRESET = {
  MORNING_3_OF_10: "morning-3-of-10",
  MORNING_3_OF_10_SHORT_FIRST: "morning-3-of-10-short-first",
  MORNING_34_OF_100: "morning-34-of-100",
  EVENING_34_OF_100: "evening-34-of-100",
  MORNING_FINISHED: "morning-finished",
  EVENING_FINISHED: "evening-finished",
} as const;

export type AthkarPresetId = (typeof ATHKAR_PRESET)[keyof typeof ATHKAR_PRESET];

export const ATHKAR_WITH_AUDIO_PRESET = {
  TRACK_2_AT_1M14S: "track-2-at-1m14s",
  MORNING_PLAYING: "morning-playing",
} as const;

export const HIJRI_CALENDAR_PRESET = {
  DEFAULT: "default",
  // The first nine days are recommended fasts; Eid and Tashreeq follow.
  DHUL_HIJJAH_1447_ARAFAH: "dhul-hijjah-1447-arafah",
} as const;

export type HijriCalendarPresetId =
  (typeof HIJRI_CALENDAR_PRESET)[keyof typeof HIJRI_CALENDAR_PRESET];

export const PRAYER_TIMES_PRESET = {
  MAKKAH_DHUHR_2H14M: "makkah-dhuhr-2h14m",
  // The same moment, 10:46 local, set in Istanbul; Dhuhr is next.
  ISTANBUL_DHUHR: "istanbul-dhuhr",
  // The Istanbul shot with Other Times opened.
  ISTANBUL_DHUHR_OTHER_TIMES: "istanbul-dhuhr-other-times",
} as const;

export type PrayerTimesPresetId = (typeof PRAYER_TIMES_PRESET)[keyof typeof PRAYER_TIMES_PRESET];

export const QADA_PRESET = {
  MISSED_3_2_4_1_2: "missed-3-2-4-1-2",
  // Most of one Ramadan's days still owed, two older batches, five made up.
  BATCHES_4_3_2_DONE_5: "batches-4-3-2-done-5",
} as const;

export type QadaPresetId = (typeof QADA_PRESET)[keyof typeof QADA_PRESET];

export const RELIABLE_ALARMS_PRESET = {
  FAJR_RINGING: "fajr-ringing",
  FAJR_RINGING_PINNED: "fajr-ringing-pinned",
  // The same alarm asking one easy sum, drawn the same in every locale.
  FAJR_RINGING_MATH: "fajr-ringing-math",
} as const;

export type ReliableAlarmsPresetId =
  (typeof RELIABLE_ALARMS_PRESET)[keyof typeof RELIABLE_ALARMS_PRESET];
