import { RAMADAN_MONTH } from "@/constants/Hijri";
import { HijriNative, type HijriDate } from "@/utils/date";
import { HIJRI_NO_OFFSET } from "@/utils/hijriAdjustment";

/** The Hijri date of the day `moment` falls on in `timezone`, moved by `offset` days. */
export const hijriDateAt = (moment: Date, timezone: string, offset: number): HijriDate => {
  // hijri-native reads Unix seconds.
  const date = HijriNative.fromTimestamp(Math.floor(moment.getTime() / 1000), timezone);
  return offset === HIJRI_NO_OFFSET ? date : HijriNative.addDays(date, offset);
};

/**
 * Whether `moment` falls on a day of Ramadan, by the reader's corrected calendar.
 * A zone the calendar cannot read counts as not Ramadan, so a caption never throws.
 */
export const isRamadanAt = (moment: Date, timezone: string, offset: number): boolean => {
  try {
    return hijriDateAt(moment, timezone, offset).month === RAMADAN_MONTH;
  } catch {
    return false;
  }
};
