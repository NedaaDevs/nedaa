import type { LogEventSpec } from "@/constants/LogEvents";
import { SchedulingSkipReason } from "@/enums/notifications";

// `LogEvents.ts` spreads this file, so it imports only types from there;
// levels and kinds are literals, checked by the `satisfies` at the end.

/** The log file booking lines are written to. */
export const BOOKING_LOG_AREA = {
  NOTIFICATIONS: "notifications",
} as const;

/** Why a booking run ran. */
export const BOOKING_REASON = {
  LAUNCH: "launch",
  BACKGROUND_REFRESH: "background_refresh",
  /** An alert setting or reminder changed, or an edit session closed. */
  SETTINGS_CHANGED: "settings_changed",
  /** The app came back on a day not yet booked. */
  NEW_DAY: "new_day",
  /** A run that failed earlier left the booking owed. */
  OWED: "owed",
  FORCED: "forced",
  PLACE_CHANGED: "place_changed",
  CALCULATION_CHANGED: "calculation_changed",
  REMINDERS_CHANGED: "reminders_changed",
  QADA_CHANGED: "qada_changed",
  OTHER: "other",
} as const;
export type BookingReason = (typeof BOOKING_REASON)[keyof typeof BOOKING_REASON];

/** The group of alerts one booking run covers. */
export const BOOKING_KIND = {
  /** Athan, iqama, pre-athan and other-timing alerts for the coming days. */
  PRAYER_TIMES: "prayer_times",
  ATHKAR: "athkar",
  QADA: "qada",
  QURAN: "quran",
} as const;
export type BookingKind = (typeof BOOKING_KIND)[keyof typeof BOOKING_KIND];

/** What a refused booking was for. */
export const BOOKED_ALERT = {
  ATHAN: "athan",
  IQAMA: "iqama",
  PRE_ATHAN: "pre_athan",
  OTHER_TIMING: "other_timing",
  /** The reminder to open the app, booked after the last alert. */
  REOPEN: "reopen",
  /** Android's native player for a full athan or iqama. */
  ATHAN_PLAYER: "athan_player",
  ATHKAR: "athkar",
  QADA: "qada",
  QURAN: "quran",
} as const;
export type BookedAlert = (typeof BOOKED_ALERT)[keyof typeof BOOKED_ALERT];

/** Why the system did not take a booking. */
export const BOOKING_REFUSAL = {
  NO_PERMISSION: "no_permission",
  /** The time had passed, or was not a valid date, when the booking was made. */
  PAST_TIME: "past_time",
  /** The notifications library threw. */
  SYSTEM_ERROR: "system_error",
  /** The native alarm module is not in this build. */
  NO_MODULE: "no_module",
  /** Android 12+ without the exact-alarm permission. */
  NO_EXACT_ALARM: "no_exact_alarm",
  /** The native athan player threw. */
  NATIVE_ERROR: "native_error",
} as const;
export type BookingRefusal = (typeof BOOKING_REFUSAL)[keyof typeof BOOKING_REFUSAL];

/** The Android channel work that failed. */
export const CHANNEL_STEP = {
  DELETE: "delete",
  CREATE: "create",
  /** A chosen sound has no file, so its channel was not made. */
  SOUND_GONE: "sound_gone",
  CHECK: "check",
  INSPECT: "inspect",
} as const;
export type ChannelStep = (typeof CHANNEL_STEP)[keyof typeof CHANNEL_STEP];

/** The notification listener work that failed. */
export const LISTENER_STEP = {
  CONFIGURE: "configure",
  RECEIVE: "receive",
  CLEANUP: "cleanup",
} as const;
export type ListenerStep = (typeof LISTENER_STEP)[keyof typeof LISTENER_STEP];

export const BOOKING_LOG_EVENT = {
  /** One per run: `cut` is what the iOS limit left out, `fired` what fired. */
  ALERTS_BOOKED: {
    name: "alerts.booked",
    area: BOOKING_LOG_AREA.NOTIFICATIONS,
    level: "INFO",
    fields: {
      kind: BOOKING_KIND,
      reason: BOOKING_REASON,
      wanted: "number",
      booked: "number",
      cut: "number",
      refused: "number",
      fired: "number",
      reopen: "boolean",
      /** Whole hours from the run to its last booking. */
      hours: "number",
    },
  },
  /** One per refusal cause in a run; the first refusal's error is attached. */
  ALERTS_BOOK_REFUSED: {
    name: "alerts.book_refused",
    area: BOOKING_LOG_AREA.NOTIFICATIONS,
    level: "WARN",
    fields: {
      kind: BOOKING_KIND,
      alert: BOOKED_ALERT,
      code: BOOKING_REFUSAL,
      count: "number",
    },
  },
  /** A run that booked nothing on purpose. */
  ALERTS_SKIPPED: {
    name: "alerts.skipped",
    area: BOOKING_LOG_AREA.NOTIFICATIONS,
    level: "WARN",
    fields: { reason: BOOKING_REASON, skip: SchedulingSkipReason },
  },
  /** A run that threw; what it booked before the throw stays booked. */
  ALERTS_RUN_FAILED: {
    name: "alerts.run_failed",
    area: BOOKING_LOG_AREA.NOTIFICATIONS,
    level: "ERROR",
    fields: { kind: BOOKING_KIND, reason: BOOKING_REASON },
  },
  /** A cancel that failed, so old alerts of this kind may still fire. */
  ALERTS_CANCEL_FAILED: {
    name: "alerts.cancel_failed",
    area: BOOKING_LOG_AREA.NOTIFICATIONS,
    level: "ERROR",
    fields: { kind: BOOKING_KIND, alert: BOOKED_ALERT },
  },
  ALERTS_CHANNEL_FAILED: {
    name: "alerts.channel_failed",
    area: BOOKING_LOG_AREA.NOTIFICATIONS,
    level: "WARN",
    fields: { kind: BOOKING_KIND, step: CHANNEL_STEP },
  },
  ALERTS_LISTENER_FAILED: {
    name: "alerts.listener_failed",
    area: BOOKING_LOG_AREA.NOTIFICATIONS,
    level: "WARN",
    fields: { step: LISTENER_STEP },
  },
} as const satisfies Record<string, LogEventSpec>;
