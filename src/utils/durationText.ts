import type { TFunction } from "i18next";

import i18n from "@/localization/i18n";

/** Joins an hours part and a minutes part: one key on screen, one spoken. */
export const DURATION_JOIN = {
  SHOWN: "common.durationBoth",
  SPOKEN: "a11y.today.durationBoth",
} as const;
export type DurationJoin = (typeof DURATION_JOIN)[keyof typeof DURATION_JOIN];

// A language without the joined form keeps its own whole word, not English.
const part = (t: TFunction, joined: string, whole: string, count: number) =>
  t(i18n.exists(joined, { fallbackLng: [] }) ? joined : whole, { count });

/** Whole minutes as hours and minutes, naming only the parts above zero. */
export const durationText = (
  minutes: number,
  t: TFunction,
  join: DurationJoin = DURATION_JOIN.SHOWN
): string => {
  if (minutes <= 0) return t("common.underMinute");
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  if (!rest) return t("common.hour", { count: hours });
  if (!hours) return t("common.minute", { count: rest });
  // Joined, Arabic drops "one": "ساعة و5 دقائق", not "ساعة واحدة و5 دقائق".
  return t(join, {
    hours: part(t, "common.hourPart", "common.hour", hours),
    minutes: part(t, "common.minutePart", "common.minute", rest),
  });
};
