// Developer trigger: hold a SQLite write lock on an App Group database.

/** The database whose write lock a hold takes. */
export const LOCK_HOLD_ACTION = {
  ALARM_DB: "alarmDb",
  PRAYER_DB: "prayerDb",
} as const;
export type LockHoldAction = (typeof LOCK_HOLD_ACTION)[keyof typeof LOCK_HOLD_ACTION];

export const LOCK_HOLD_STATUS = {
  IDLE: "idle",
  HOLDING: "holding",
  RELEASED: "released",
} as const;
export type LockHoldStatus = (typeof LOCK_HOLD_STATUS)[keyof typeof LOCK_HOLD_STATUS];

export const LOCK_HOLD_DEFAULT_SECONDS = 60;
