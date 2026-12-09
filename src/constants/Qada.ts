/** What a `qada_history` row records: a batch the person added, or days made up. */
export const QADA_ENTRY_TYPE = {
  ADDED: "added",
  COMPLETED: "completed",
  REMOVED: "removed",
} as const;
export type QadaEntryType = (typeof QADA_ENTRY_TYPE)[keyof typeof QADA_ENTRY_TYPE];

/** A batch with days left is pending. */
export const QADA_ENTRY_STATUS = {
  PENDING: "pending",
  COMPLETED: "completed",
  DELETED: "deleted",
} as const;
export type QadaEntryStatus = (typeof QADA_ENTRY_STATUS)[keyof typeof QADA_ENTRY_STATUS];

/** Days a new batch can hold. */
export const QADA_BATCH_DAYS = { MIN: 1, MAX: 999 } as const;

/** Days before Ramadan the reminder can fire, and the count it starts on. */
export const QADA_REMINDER_DAYS = { MIN: 1, MAX: 365, DEFAULT: 30 } as const;

/** One-tap sizes in the add sheet. */
export const QADA_QUICK_DAYS = [1, 3, 7] as const;

/** Recorded days the history lists. */
export const QADA_HISTORY_LIMIT = 60;

/** When the qada reminder fires: never, before Ramadan, or on a chosen date. */
export const QADA_REMINDER_TYPE = {
  NONE: "none",
  RAMADAN: "ramadan",
  CUSTOM: "custom",
} as const;
export type QadaReminderType = (typeof QADA_REMINDER_TYPE)[keyof typeof QADA_REMINDER_TYPE];

/** Test ids for the Qada home's column. */
export const QADA_SCREEN_PART = { COLUMN: "qada-column" } as const;
