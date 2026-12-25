import { ScheduledAlarmType } from "@/enums/alarm";

/** Ringing type at the Default text size; the app text scale multiplies it. */
export const RINGING_TYPE = {
  NAME: { fontSize: 44, lineHeight: 60 },
  TIME: { fontSize: 104, lineHeight: 120 },
  /** A snooze's minutes and seconds, narrower so five reels fit a phone. */
  COUNT: { fontSize: 72, lineHeight: 84 },
  /** The adhan's words under the ring; the line box clears the tanween. */
  CALL: { fontSize: 26, lineHeight: 44 },
} as const;

/** The ring behind the time: its size, the time's room inside it, line and breath. */
export const RINGING_HALO = {
  SIZE: 316,
  TIME_WIDTH: 244,
  RING: 1.5,
  BREATH_MS: 2400,
  SCALE: 1.06,
  REST_OPACITY: 0.3,
  LOW_OPACITY: 0.08,
} as const;

/** The ringing column's widest, so an expanded screen keeps it narrow. */
export const RINGING_MAX_WIDTH = 420;

/** The ground's shape: the day wash's depth; the night glow's ellipse, in screen shares. */
export const RINGING_GROUND_SHAPE = {
  WASH_DEPTH: 240,
  GLOW: { RADIUS_X: 0.8, RADIUS_Y: 0.32, X: 0.88, Y: -0.06, CLEAR_AT: 64 },
} as const;

/** Test ids of the ringing screen and the stopped panel. */
export const RINGING_PART = {
  GROUND: "ringing-ground",
  /** The face or the task; it gives way first and scrolls in a short window. */
  BODY: "ringing-body",
  /** Stop and what sits with it; it scrolls once it outgrows the column. */
  FOOT: "ringing-foot",
  HALO: "ringing-halo",
  /** The ring's place over a call, and the call. */
  RING_ROOM: "ringing-ring-room",
  CALL: "ringing-call",
  SNOOZE_OFF: "ringing-snooze-off",
  SOLVED: "alarm-solved",
  SUNRISE: "alarm-sunrise",
} as const;

/** What the big time on the ringing screen shows. */
export const RINGING_TIME = { PRAYER: "prayer", CLOCK: "clock" } as const;
export type RingingTime = (typeof RINGING_TIME)[keyof typeof RINGING_TIME];

/** Snooze's place under the main button; the other values are locale keys. */
export const SNOOZE_PLACE = {
  BUTTON: "button",
  USED_UP: "alarm.ringing.snoozeUsedUp",
  OFF: "alarm.ringing.snoozeOff",
} as const;
export type SnoozePlace = (typeof SNOOZE_PLACE)[keyof typeof SNOOZE_PLACE];

/** Words said in Arabic in every locale, and the locale key of their meaning. */
export type AlarmSaying = Readonly<{ words: string; meaning: string }>;

// RingingStrings.kt holds this table's twin, pinned by ringing-call.tsv.
/** The adhan's words shown while an alarm rings; only Fajr's adhan has its own. */
export const RINGING_CALL: Record<ScheduledAlarmType, AlarmSaying | null> = {
  [ScheduledAlarmType.FAJR]: {
    words: "الصلاة خيرٌ من النوم",
    meaning: "alarm.ringing.fajrCall",
  },
  [ScheduledAlarmType.JUMMAH]: null,
  [ScheduledAlarmType.CUSTOM]: null,
};

export type AlarmGreeting = Readonly<{
  title: string;
  subtitle: string;
  /** Said in Arabic in every locale, with its meaning below. */
  dhikr: string;
  meaning: string;
}>;

// RingingStrings.kt holds this table's twin, pinned by alarm-greeting.tsv.
/** The greeting after each prayer alarm; a custom alarm has none. */
export const ALARM_GREETING: Record<ScheduledAlarmType, AlarmGreeting | null> = {
  [ScheduledAlarmType.FAJR]: {
    title: "alarm.complete.fajr.title",
    subtitle: "alarm.complete.fajr.subtitle",
    dhikr: "اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور",
    meaning: "alarm.complete.morningDhikr.translation",
  },
  [ScheduledAlarmType.JUMMAH]: {
    title: "alarm.complete.friday.title",
    subtitle: "alarm.complete.friday.subtitle",
    dhikr: "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ",
    meaning: "alarm.complete.fridayDhikr.translation",
  },
  [ScheduledAlarmType.CUSTOM]: null,
};
