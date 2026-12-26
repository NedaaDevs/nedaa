import { QURAN_PATH_ROOTS } from "@/constants/AppRoutes";
import {
  MORE_CARD_MAX_DAYS,
  PRAYER_QUIET_AFTER_MS,
  PRAYER_QUIET_BEFORE_MS,
  PROMPT_MIN_AGE_MS,
  PROMPT_MIN_OPENED_DAYS,
  RATING_GAP_MS,
  RATING_MIN_LAUNCHES,
  RATING_MOMENT,
  type RatingMoment,
} from "@/constants/FeedbackPrompts";
import { PRAYER_IDS } from "@/constants/Prayer";
import type { DayPrayerTimes } from "@/types/prayerTimes";

/** Any Quran screen: the reader, its lists, and listening. */
export const isQuranPath = (pathname: string): boolean => {
  const [first = ""] = pathname.split("/").filter(Boolean);
  const top = `/${first}`;
  return QURAN_PATH_ROOTS.some((root) => top === root || top.startsWith(`${root}-`));
};

/** The local calendar day, as a value to compare. */
export const localDay = (now: Date): string =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");

type DayTimes = Pick<DayPrayerTimes, "timings"> | null;

/** Whether `now` is too close to a prayer. Outside the times it can read, it is. */
export const isNearPrayer = (now: number, days: readonly DayTimes[]): boolean => {
  const times = days
    .flatMap((day) => (day === null ? [] : PRAYER_IDS.map((id) => Date.parse(day.timings[id]))))
    .filter(Number.isFinite);
  return (
    !times.some((time) => time <= now) ||
    !times.some((time) => time >= now) ||
    times.some(
      (time) => now >= time - PRAYER_QUIET_BEFORE_MS && now <= time + PRAYER_QUIET_AFTER_MS
    )
  );
};

type Usage = {
  now: number;
  /** First launch of this major on the device; null when unrecorded. */
  majorSince: string | null;
  openedDays: number;
};

/** Long enough on this major, and opened on enough different days. */
export const hasSettledIn = ({ now, majorSince, openedDays }: Usage): boolean =>
  majorSince !== null &&
  now - Date.parse(majorSince) >= PROMPT_MIN_AGE_MS &&
  openedDays >= PROMPT_MIN_OPENED_DAYS;

type MoreCardDay = { today: string; shownDays: readonly string[]; ratingDay: string | null };

/** The new-user card keeps off a rating day, and shows on a few days only. */
export const mayShowMoreCard = ({ today, shownDays, ratingDay }: MoreCardDay): boolean =>
  ratingDay !== today && (shownDays.includes(today) || shownDays.length < MORE_CARD_MAX_DAYS);

export type RatingFacts = {
  moment: RatingMoment;
  now: number;
  /** Installed new on a major that records it, so never an upgrade. */
  newInstall: boolean;
  majorSince: string | null;
  version: string;
  lastVersion: string | null;
  lastAskedAt: number | null;
  /** Launches on the running version. */
  launches: number;
  moreCardShownToday: boolean;
};

/** Whether the store may be asked for its dialog, by who and when alone. */
export const isRatingDue = ({
  moment,
  now,
  newInstall,
  majorSince,
  version,
  lastVersion,
  lastAskedAt,
  launches,
  moreCardShownToday,
}: RatingFacts): boolean => {
  if (!newInstall || moreCardShownToday || version === lastVersion) return false;
  if (lastAskedAt !== null && now - lastAskedAt < RATING_GAP_MS) return false;

  const opensOnly = moment === RATING_MOMENT.RETURN_TO_TODAY;
  // A finished Athkar or Umrah stands on its own the first time only.
  if ((opensOnly || lastAskedAt !== null) && launches < RATING_MIN_LAUNCHES) return false;
  return !opensOnly || (majorSince !== null && now - Date.parse(majorSince) >= PROMPT_MIN_AGE_MS);
};
