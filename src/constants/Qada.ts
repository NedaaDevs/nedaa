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

/** "Start reminding" choices, in days before Ramadan. */
export const QADA_LEAD_DAYS = { WEEK: 7, TWO_WEEKS: 14, MONTH: 30, TWO_MONTHS: 60 } as const;
export type QadaLeadDays = (typeof QADA_LEAD_DAYS)[keyof typeof QADA_LEAD_DAYS];

/** One-tap sizes in the add sheet. */
export const QADA_QUICK_DAYS = [3, 7, 30] as const;

/** The add sheet's choice beside the two recent Ramadans: a name in the reader's own words. */
export const QADA_OTHER_RAMADAN = "other" as const;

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

/** A tap on the Android widget, as its journal (QADA_WIDGET_OPS_FILE) names it. */
export const QADA_WIDGET_OP = { RECORD: "record", UNDO: "undo" } as const;
export type QadaWidgetOpKind = (typeof QADA_WIDGET_OP)[keyof typeof QADA_WIDGET_OP];
