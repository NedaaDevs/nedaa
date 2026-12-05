import { OBSERVANCES, type ObservanceDef, type Recurrence } from "@/constants/Observances";
import { ObservanceClass } from "@/enums/observances";
import { RAMADAN_MONTH } from "@/constants/Hijri";
import { MARK_ORDER } from "@/constants/ObservanceMarks";

export type HijriParts = { year: number; month: number; day: number };

export type ResolveDayArgs = {
  hijri: HijriParts;
  /** Already shifted by the user's hijriDaysOffset. */
  gregorian: Date;
  /** 29 or 30, from HijriNative.getDaysInMonth. */
  daysInMonth: number;
};

const matches = (recurrence: Recurrence, args: ResolveDayArgs): boolean => {
  const { hijri, gregorian, daysInMonth } = args;
  switch (recurrence.kind) {
    case "hijri-monthly":
      return recurrence.days.includes(hijri.day);
    case "weekday":
      return recurrence.weekdays.includes(gregorian.getDay());
    case "hijri-fixed":
      return hijri.month === recurrence.month && hijri.day === recurrence.day;
    case "hijri-range":
      return (
        hijri.month === recurrence.month &&
        hijri.day >= recurrence.from &&
        hijri.day <= recurrence.to
      );
    case "hijri-last-n":
      return hijri.month === recurrence.month && hijri.day >= daysInMonth - recurrence.count + 1;
  }
};

type WeeklyObservance = ObservanceDef & {
  recurrence: Extract<Recurrence, { kind: "weekday" }>;
};

/** Observances that belong to a weekday, drawn on the column header. */
export const isWeekly = (observance: ObservanceDef): observance is WeeklyObservance =>
  observance.recurrence.kind === "weekday";

const withoutRecommendedFasts = (observances: readonly ObservanceDef[]) =>
  observances.filter((o) => o.observanceClass !== ObservanceClass.RECOMMENDED_FAST);

// The whole of Ramadan is an obligatory fast, so a recommendation to fast
// tells the reader nothing.
const forMonth = (observances: readonly ObservanceDef[], month: number) =>
  month === RAMADAN_MONTH ? withoutRecommendedFasts(observances) : [...observances];

/**
 * Every observance that applies to one day, with the fasting rules resolved.
 * Pure: the caller supplies the offset-adjusted Gregorian date and the month
 * length, so nothing here touches the native calendar.
 */
export const resolveDay = (args: ResolveDayArgs): ObservanceDef[] => {
  const matched = forMonth(
    OBSERVANCES.filter((o) => matches(o.recurrence, args)),
    args.hijri.month
  );

  // A prohibition clears every fasting recommendation on the same day. It never
  // moves one to another date: that substitution is one school's position.
  return matched.some((o) => o.observanceClass === ObservanceClass.FASTING_FORBIDDEN)
    ? withoutRecommendedFasts(matched)
    : matched;
};

/**
 * A day with a fast on it: every day of Ramadan, or a recommended fast.
 * `resolveDay` clears the recommendation on a day fasting is not permitted.
 */
export const isFastDay = (observances: readonly ObservanceDef[], month: number): boolean =>
  month === RAMADAN_MONTH ||
  observances.some((o) => o.observanceClass === ObservanceClass.RECOMMENDED_FAST);

/**
 * The observances a day cell shows and says. Weekly ones are left to the day
 * detail, so a cell carries only its dated marks.
 */
export const datedObservances = (observances: readonly ObservanceDef[]): ObservanceDef[] =>
  observances.filter((o) => !isWeekly(o));

/** The classes a day cell draws, in legend order. */
export const cellMarks = (observances: readonly ObservanceDef[]): ObservanceClass[] => {
  const dated = datedObservances(observances);
  return MARK_ORDER.filter((observanceClass) =>
    dated.some((o) => o.observanceClass === observanceClass)
  );
};
