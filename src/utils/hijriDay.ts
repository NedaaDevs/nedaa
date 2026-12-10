import { RAMADAN_MONTH } from "@/constants/Hijri";
import { AppLogger } from "@/utils/appLogger";
import { deviceTimeZone, HijriNative, type HijriDate } from "@/utils/date";
import { HIJRI_NO_OFFSET } from "@/utils/hijriAdjustment";

const log = AppLogger.create("hijri");
// Zones already logged, so each is logged once per launch.
const unreadZones = new Set<string>();

/** The Hijri date of the day `moment` falls on in `timezone`, moved by `offset` days. */
export const hijriDateAt = (moment: Date, timezone: string, offset: number): HijriDate => {
  // hijri-native reads Unix seconds.
  const date = HijriNative.fromTimestamp(Math.floor(moment.getTime() / 1000), timezone);
  return offset === HIJRI_NO_OFFSET ? date : HijriNative.addDays(date, offset);
};

/**
 * The Hijri date of `moment` at the place, moved by `offset` days. Android's
 * calendar throws on a zone its time-zone data lacks; it reads the phone's own
 * zone, though that day may differ from the place's.
 */
export const hijriDateAtPlace = (moment: Date, timezone: string, offset: number): HijriDate => {
  try {
    return hijriDateAt(moment, timezone, offset);
  } catch (error) {
    // A moment that is no time fails in every zone; the zone is not at fault.
    if (Number.isNaN(moment.getTime())) throw error;
    if (!unreadZones.has(timezone)) {
      unreadZones.add(timezone);
      const reason = error instanceof Error ? `: ${error.message}` : "";
      log.w("Calendar", `cannot read ${timezone}, using the phone's zone${reason}`);
    }
    return hijriDateAt(moment, deviceTimeZone(), offset);
  }
};

/** Whether `moment` falls on a day of Ramadan, by the reader's corrected calendar. */
export const isRamadanAt = (moment: Date, timezone: string, offset: number): boolean =>
  // A moment that is no time is on no day, so on no day of Ramadan.
  !Number.isNaN(moment.getTime()) &&
  hijriDateAtPlace(moment, timezone, offset).month === RAMADAN_MONTH;
