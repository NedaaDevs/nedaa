import { DURATION_MS } from "@/constants/Motion";
import { PRAYER_ID } from "@/constants/Prayer";

export const DAYS_PER_WEEK = 7;

/** Weekday numbers from Sunday, as `Date.getDay` gives them. */
export const WEEKDAYS = Array.from({ length: DAYS_PER_WEEK }, (_, weekday) => weekday);

/** A day cell's height; marks and outlines draw inside it. */
export const DAY_CELL_HEIGHT = 60;

/** A recommended fast's ring round the numeral, kept lighter than today's disc. */
export const RECOMMENDED_RING_WIDTH = 1.5;

/**
 * Today's disc, by what it marks: a day's numeral in the grid, or this month's
 * number in the jump panel.
 */
export const TODAY_MARK = {
  DAY: { DISC: "$7", TEXT: "xl" },
  MONTH: { DISC: "$5", TEXT: "xs" },
} as const;
export type TodayMarkScale = keyof typeof TODAY_MARK;

/** How far a new month slides in from the side it came from. */
export const MONTH_SLIDE = 12;

export const MONTH_CHANGE_MS = DURATION_MS.GENTLE;

/** The day detail cross-fades when the selected day changes. */
export const DETAIL_FADE_MS = 180;

/** The jump panel rises this far as it fades in. */
export const JUMP_PANEL_RISE = 8;

export const JUMP_PANEL_MS = DURATION_MS.GENTLE;

export const HIJRI_CALENDAR_TEST_ID = {
  WEEKDAY: "hijri-weekday",
  TODAY_MARK: "hijri-today-mark",
  LEGEND: "hijri-legend",
  MONTH_COLUMN: "hijri-month-column",
  DAY_COLUMN: "hijri-day-column",
  SCROLL: "hijri-scroll",
  CONTENT: "hijri-content",
  OCCASIONS: "hijri-occasions",
  FAST_ROW: {
    [PRAYER_ID.FAJR]: "hijri-fast-fajr",
    [PRAYER_ID.MAGHRIB]: "hijri-fast-maghrib",
  },
} as const;

/** The month arrows' icon size; the icon ramp has no 22 step. */
export const NAV_ICON_SIZE = 22;

/** The prayers that open and close a fast, with what each one marks. */
export const FAST_PRAYERS = [
  { id: PRAYER_ID.FAJR, roleKey: "hijriCalendar.fastTimes.begins" },
  { id: PRAYER_ID.MAGHRIB, roleKey: "hijriCalendar.fastTimes.ends" },
] as const;

/** Where a fast day's times stand: being read, read, or not stored. */
export const FAST_TIMES_STATE = {
  READING: "reading",
  STORED: "stored",
  MISSING: "missing",
} as const;
export type FastTimesState = (typeof FAST_TIMES_STATE)[keyof typeof FAST_TIMES_STATE];

/** A route param that opens the calendar scrolled to one of its parts. */
export const HIJRI_CALENDAR_PARAM = { SECTION: "section" } as const;
export type HijriCalendarParam = (typeof HIJRI_CALENDAR_PARAM)[keyof typeof HIJRI_CALENDAR_PARAM];

/** The parts of the calendar a route can open on. */
export const HIJRI_CALENDAR_SECTION = {
  OCCASIONS: "occasions",
  /** The jump panel, open on a Gregorian date. */
  CONVERTER: "converter",
} as const;
export type HijriCalendarSection =
  (typeof HIJRI_CALENDAR_SECTION)[keyof typeof HIJRI_CALENDAR_SECTION];

/** The calendar the jump panel moves by: a Hijri month, or a Gregorian date. */
export const JUMP_CALENDAR = { HIJRI: "hijri", GREGORIAN: "gregorian" } as const;
export type JumpCalendar = (typeof JUMP_CALENDAR)[keyof typeof JUMP_CALENDAR];

/** The panel's choice, in reading order. */
export const JUMP_CALENDARS = Object.values(JUMP_CALENDAR);

/** A day cell's widest on a phone, as the design draws it. */
const PHONE_CELL_MAX_WIDTH = 52;

/** A day cell's narrowest: the 44 pt touch floor. */
export const DAY_CELL_MIN_WIDTH = 44;

/** The month column's and the day column's shares of an expanded row. */
export const EXPANDED_COLUMN_FLEX = { MONTH: 6, DAY: 5 } as const;

/**
 * The month column on an expanded screen: at most seven phone-sized cells, so the
 * month reads as a printed page, and at least seven cells at the touch floor.
 */
export const EXPANDED_MONTH_WIDTH = {
  MIN: DAYS_PER_WEEK * DAY_CELL_MIN_WIDTH,
  MAX: DAYS_PER_WEEK * PHONE_CELL_MAX_WIDTH,
} as const;

/** The widest the day's column draws beside the month, so its lines stay short. */
export const EXPANDED_DAY_MAX_WIDTH = 480;

/** The least height of a coming-occasion row. */
export const OCCASION_ROW_MIN_HEIGHT = 60;
