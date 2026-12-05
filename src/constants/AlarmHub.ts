import type { IssueCategory } from "@/utils/alarmReport";

/** Each kind of alarm problem a report can name, in the order offered. */
export const ALARM_ISSUE_LABEL_KEY = {
  alarm_not_firing: "alarm.report.alarmNotFiring",
  wrong_time: "alarm.report.wrongTime",
  no_sound: "alarm.report.noSound",
  cant_dismiss: "alarm.report.cantDismiss",
  other: "alarm.report.other",
} as const satisfies Record<IssueCategory, string>;

/** What the hub's hero says of the Fajr alarm. */
export const ALARM_HERO_STATE = {
  /** On, with its next ring time known. */
  READY: "ready",
  /** On, its ring time not yet known. */
  ON: "on",
  OFF: "off",
} as const;
export type AlarmHeroState = (typeof ALARM_HERO_STATE)[keyof typeof ALARM_HERO_STATE];

/** A streak shorter than this is not shown. */
export const ALARM_STREAK_MIN = 2;

/** The permission page's column on a wide window; no size token is 400. */
export const ALARM_GATE_MAX_WIDTH = 400;

/** Test ids for the hub's parts. */
export const ALARM_HUB_PART = {
  HERO: "alarm-hub-hero",
  DEVICE_READY: "alarm-hub-device-ready",
  GATE_PROGRESS: "alarm-hub-gate-progress",
  ROW_STATE: "alarm-hub-row-state",
  RING_TIME: "alarm-ring-time",
  RING_DAY: "alarm-ring-day",
  RING_LINE: "alarm-ring-line",
} as const;

/** How much room a ring time takes: a row's trailing block, or a hero line. */
export const RING_TIME_SIZE = { COMPACT: "compact", FULL: "full" } as const;
export type RingTimeSize = (typeof RING_TIME_SIZE)[keyof typeof RING_TIME_SIZE];
