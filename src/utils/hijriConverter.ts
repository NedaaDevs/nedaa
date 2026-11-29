import { HIJRI_MONTHS_PER_YEAR, HIJRI_YEAR_MAX, HIJRI_YEAR_MIN } from "@/constants/Hijri";
import { DATE_PART, HIJRI_DATE_PARAM, type DatePart } from "@/constants/HijriConverter";
import { HijriNative, type HijriDate } from "@/utils/date";
import { HIJRI_NO_OFFSET } from "@/utils/hijriAdjustment";

/** A day in either calendar, its month counted from 1. */
export type YearMonthDay = { year: number; month: number; day: number };

/** The Gregorian day a shown Hijri date falls on: an offset of +1 lands a day earlier. */
export const gregorianOfHijri = ({ year, month, day }: HijriDate, offset: number): Date => {
  const g = HijriNative.toGregorian(year, month, day);
  return new Date(g.year, g.month - 1, g.day - offset);
};

/** The Hijri date shown for a Gregorian day, with the offset added. */
export const hijriOfGregorian = ({ year, month, day }: YearMonthDay, offset: number): HijriDate => {
  const calculated = HijriNative.toHijri(year, month, day);
  return offset === HIJRI_NO_OFFSET ? calculated : HijriNative.addDays(calculated, offset);
};

/** The table's first and last days in Gregorian dates, without any offset. */
export const hijriRange = () => {
  const lastLength = HijriNative.getDaysInMonth(HIJRI_MONTHS_PER_YEAR, HIJRI_YEAR_MAX);
  return {
    first: gregorianOfHijri({ year: HIJRI_YEAR_MIN, month: 1, day: 1 }, HIJRI_NO_OFFSET),
    last: gregorianOfHijri(
      { year: HIJRI_YEAR_MAX, month: HIJRI_MONTHS_PER_YEAR, day: lastLength },
      HIJRI_NO_OFFSET
    ),
  };
};

/** True for a year the Umm al-Qura table holds. */
export const isTableYear = (year: number) => year >= HIJRI_YEAR_MIN && year <= HIJRI_YEAR_MAX;

export const daysInGregorianMonth = (year: number, month: number) =>
  new Date(year, month, 0).getDate();

/** A Hijri month's length, in the order the picker asks for it. */
export const daysInHijriMonth = (year: number, month: number) =>
  HijriNative.getDaysInMonth(month, year);

/** The date with one part set; a day the month lacks becomes its last, and `clamped` says so. */
export const withDatePart = (
  date: YearMonthDay,
  part: DatePart,
  value: number,
  daysIn: (year: number, month: number) => number
): { date: YearMonthDay; clamped: boolean } => {
  const next = { ...date, [part]: value };
  const length = daysIn(next.year, next.month);
  if (part === DATE_PART.DAY || next.day <= length) return { date: next, clamped: false };
  return { date: { ...next, day: length }, clamped: true };
};

/** A Hijri date as the route params the calendar and the converter read. */
export const hijriDateParams = ({ year, month, day }: HijriDate) => ({
  [HIJRI_DATE_PARAM.YEAR]: String(year),
  [HIJRI_DATE_PARAM.MONTH]: String(month),
  [HIJRI_DATE_PARAM.DAY]: String(day),
});

type RouteParams = Partial<Record<string, string | string[]>>;

const whole = (value: string | string[] | undefined) => {
  const text = Array.isArray(value) ? value[0] : value;
  return text !== undefined && /^\d+$/.test(text) ? Number(text) : null;
};

/** The Hijri date in route params, or null unless it is a day of the table. */
export const readHijriDateParams = (params: RouteParams): HijriDate | null => {
  const year = whole(params[HIJRI_DATE_PARAM.YEAR]);
  const month = whole(params[HIJRI_DATE_PARAM.MONTH]);
  const day = whole(params[HIJRI_DATE_PARAM.DAY]);
  if (year === null || month === null || day === null) return null;
  if (!isTableYear(year)) return null;
  if (month < 1 || month > HIJRI_MONTHS_PER_YEAR) return null;
  if (day < 1 || day > daysInHijriMonth(year, month)) return null;
  return { year, month, day };
};
