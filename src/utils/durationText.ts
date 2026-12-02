import type { TFunction } from "i18next";

/** Joins an hours part and a minutes part: one key on screen, one spoken. */
export const DURATION_JOIN = {
  SHOWN: "common.durationBoth",
  SPOKEN: "a11y.today.durationBoth",
} as const;
export type DurationJoin = (typeof DURATION_JOIN)[keyof typeof DURATION_JOIN];

/** Whole minutes as hours and minutes, naming only the parts above zero. */
export const durationText = (
  minutes: number,
  t: TFunction,
  join: DurationJoin = DURATION_JOIN.SHOWN
): string => {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  const hourText = t("common.hour", { count: hours });
  const minuteText = t("common.minute", { count: rest });
  if (hours && rest) return t(join, { hours: hourText, minutes: minuteText });
  return hours ? hourText : minuteText;
};
