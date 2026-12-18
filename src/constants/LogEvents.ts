import { SAVE_LOG_EVENT } from "@/constants/logEvents/saves";
import { PERSIST_LOG_EVENT } from "@/constants/logEvents/persist";
import { AUDIO_LOG_EVENT } from "@/constants/logEvents/audio";
import { BACKGROUND_TASK_LOG_EVENT } from "@/constants/logEvents/backgroundTasks";
import { BOOKING_LOG_AREA, BOOKING_LOG_EVENT } from "@/constants/logEvents/booking";
import { PLACE_TIMES_EVENT } from "@/constants/logEvents/placeAndTimes";
import { QURAN_LOG_EVENT } from "@/constants/logEvents/quran";
import { FEEDBACK_LOG_EVENT } from "@/constants/logEvents/feedback";

// Each event names its file, level and fields. A field takes no free text,
// so nothing the user typed or where they are can reach a log line.

/** The log files ("areas") events are written to. */
export const LOG_AREA = {
  APP: "app",
  CRASH: "crash",
  ...BOOKING_LOG_AREA,
} as const;
export type LogArea = (typeof LOG_AREA)[keyof typeof LOG_AREA];

export const LOG_LEVEL = {
  DEBUG: "DEBUG",
  INFO: "INFO",
  WARN: "WARN",
  ERROR: "ERROR",
} as const;
export type LogLevel = (typeof LOG_LEVEL)[keyof typeof LOG_LEVEL];

/** Field kinds other than a word set. */
export const LOG_FIELD = {
  /** A safe integer; a fraction is refused, so a coordinate cannot pass. */
  NUMBER: "number",
  BOOLEAN: "boolean",
  /** `useSegments()` as given; each plain segment must be in `APP_ROUTE_NAMES`. */
  ROUTE: "route",
} as const;
export type LogFieldKind = (typeof LOG_FIELD)[keyof typeof LOG_FIELD];

/** A field whose value is one of a set's words. */
export type LogWordSet = Readonly<Record<string, string>>;
export type LogFieldSpec = LogFieldKind | LogWordSet;

export type LogEventSpec = {
  readonly name: string;
  readonly area: LogArea;
  readonly level: LogLevel;
  readonly fields: Readonly<Record<string, LogFieldSpec>>;
};

/** Whether iOS started the process in the background. */
export const LAUNCH_KIND = {
  FOREGROUND: "foreground",
  BACKGROUND: "background",
} as const;
export type LaunchKind = (typeof LAUNCH_KIND)[keyof typeof LAUNCH_KIND];

/** How the native reads of a launch's opener ended. */
export const LAUNCH_READ = {
  ANSWERED: "answered",
  TIMED_OUT: "timed_out",
  FAILED: "failed",
} as const;
export type LaunchRead = (typeof LAUNCH_READ)[keyof typeof LAUNCH_READ];

/** The launch steps `useInitialSetup` runs, in order. */
export const HOOK_SETUP_STEP = {
  INIT_DATABASES: "init_databases",
  INIT_CUSTOM_SOUNDS: "init_custom_sounds",
  APP_SETUP: "app_setup",
} as const;
export type HookSetupStep = (typeof HOOK_SETUP_STEP)[keyof typeof HOOK_SETUP_STEP];

/** The launch steps `appSetup` runs, in order. */
export const APP_SETUP_STEP = {
  AWAIT_REAPPLY: "await_reapply",
  LOAD_PRAYER_TIMES: "load_prayer_times",
  WAIT_ALARM_STORES: "wait_alarm_stores",
  PUSH_WAKE_TASKS: "push_wake_tasks",
  SCHEDULE_ALARMS: "schedule_alarms",
  DRAIN_QADA_WIDGET: "drain_qada_widget",
  LOAD_QADA: "load_qada",
  INIT_UMRAH_DB: "init_umrah_db",
  SCHEDULE_NOTIFICATIONS: "schedule_notifications",
  INIT_TASK_LOG: "init_task_log",
  REGISTER_BACKGROUND_REFRESH: "register_background_refresh",
  RELOAD_WIDGETS: "reload_widgets",
  SYNC_WIDGETS: "sync_widgets",
} as const;
export type AppSetupStep = (typeof APP_SETUP_STEP)[keyof typeof APP_SETUP_STEP];

/** Every launch step, the value of `launch.setup_failed`'s `step` field. */
export const SETUP_STEP = { ...HOOK_SETUP_STEP, ...APP_SETUP_STEP } as const;
export type SetupStep = (typeof SETUP_STEP)[keyof typeof SETUP_STEP];

export const LOG_EVENT = {
  ...BACKGROUND_TASK_LOG_EVENT,
  ...QURAN_LOG_EVENT,
  ...AUDIO_LOG_EVENT,
  ...FEEDBACK_LOG_EVENT,
  /** One per process that mounts the app. */
  LAUNCH_STARTED: {
    name: "launch.started",
    area: LOG_AREA.APP,
    level: LOG_LEVEL.INFO,
    fields: { kind: LAUNCH_KIND },
  },
  /** What opened the app, and how the native reads ended. */
  LAUNCH_SOURCE: {
    name: "launch.source",
    area: LOG_AREA.APP,
    level: LOG_LEVEL.INFO,
    fields: { tap: LOG_FIELD.BOOLEAN, alarm: LOG_FIELD.BOOLEAN, read: LAUNCH_READ },
  },
  /** The step that threw; the steps after it in the same block did not run. */
  LAUNCH_SETUP_FAILED: {
    name: "launch.setup_failed",
    area: LOG_AREA.CRASH,
    level: LOG_LEVEL.ERROR,
    fields: { step: SETUP_STEP },
  },
  SCREEN_SHOWN: {
    name: "screen.shown",
    area: LOG_AREA.APP,
    level: LOG_LEVEL.INFO,
    fields: { route: LOG_FIELD.ROUTE },
  },
  /** A JS error that reached the global handler. */
  CRASH_JS_ERROR: {
    name: "crash.js_error",
    area: LOG_AREA.CRASH,
    level: LOG_LEVEL.ERROR,
    fields: { fatal: LOG_FIELD.BOOLEAN },
  },
  CRASH_UNHANDLED_REJECTION: {
    name: "crash.unhandled_rejection",
    area: LOG_AREA.CRASH,
    level: LOG_LEVEL.ERROR,
    fields: {},
  },
  ...PLACE_TIMES_EVENT,
  ...BOOKING_LOG_EVENT,
  ...PERSIST_LOG_EVENT,
  ...SAVE_LOG_EVENT,
} as const satisfies Record<string, LogEventSpec>;
export type LogEvent = (typeof LOG_EVENT)[keyof typeof LOG_EVENT];
/** The `LOG_EVENT` member with this name, whatever spec carried the name. */
export type LogEventNamed<N> = Extract<LogEvent, { name: N }>;

type FieldValue<S> = S extends typeof LOG_FIELD.NUMBER
  ? number
  : S extends typeof LOG_FIELD.BOOLEAN
    ? boolean
    : S extends typeof LOG_FIELD.ROUTE
      ? readonly string[]
      : S extends LogWordSet
        ? S[keyof S]
        : never;

/** Every declared field of an event, each of its declared kind. */
export type LogEventFields<E extends LogEventSpec> = {
  [K in keyof E["fields"]]: FieldValue<E["fields"][K]>;
};
