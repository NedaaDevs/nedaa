// Developer trigger: hold a SQLite write lock on an App Group database.

/** The database whose write lock a hold takes. */
export const LOCK_HOLD_ACTION = {
  ALARM_DB: "alarmDb",
  PRAYER_DB: "prayerDb",
} as const;
export type LockHoldAction = (typeof LOCK_HOLD_ACTION)[keyof typeof LOCK_HOLD_ACTION];

/** Short database name, shared by the button label and the state line. */
export const LOCK_HOLD_ACTION_NAME: Readonly<Record<LockHoldAction, string>> = {
  [LOCK_HOLD_ACTION.ALARM_DB]: "alarm DB",
  [LOCK_HOLD_ACTION.PRAYER_DB]: "prayer DB",
};

export const LOCK_HOLD_STATUS = {
  IDLE: "idle",
  HOLDING: "holding",
  RELEASED: "released",
} as const;

export const LOCK_HOLD_DEFAULT_SECONDS = 60;
export const LOCK_HOLD_MAX_SECONDS = 600;
