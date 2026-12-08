/** The picker's columns, in reading order. */
export const DATE_PART = { DAY: "day", MONTH: "month", YEAR: "year" } as const;
export type DatePart = (typeof DATE_PART)[keyof typeof DATE_PART];

/** Where the last copy of the result stands. */
export const COPY_STATE = { IDLE: "idle", COPIED: "copied", FAILED: "failed" } as const;
export type CopyState = (typeof COPY_STATE)[keyof typeof COPY_STATE];

/** Route params that carry a Hijri date to the calendar or the converter. */
export const HIJRI_DATE_PARAM = { YEAR: "year", MONTH: "month", DAY: "day" } as const;

export const HIJRI_CONVERTER_TEST_ID = {
  RESULT: "hijri-converter-result",
  OUT_OF_RANGE: "hijri-converter-out-of-range",
  COLUMN: {
    [DATE_PART.DAY]: "hijri-converter-day",
    [DATE_PART.MONTH]: "hijri-converter-month",
    [DATE_PART.YEAR]: "hijri-converter-year",
  } satisfies Record<DatePart, string>,
} as const;
