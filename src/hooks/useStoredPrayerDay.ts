import { useEffect, useState } from "react";

import { PrayerTimesDB } from "@/services/db";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { AppLogger } from "@/utils/appLogger";
import { dateToInt } from "@/utils/date";

const log = AppLogger.create("prayer-times");

type Read = { key: number; day: DayPrayerTimes | null };

/**
 * The stored prayer day for `date`'s calendar date: undefined while it is
 * first read, null when none is stored. Null `date` reads nothing. It reads
 * again after the stored days are rewritten, keeping the last read meanwhile.
 */
export const useStoredPrayerDay = (date: Date | null): DayPrayerTimes | null | undefined => {
  const key = date === null ? null : dateToInt(date);
  const [read, setRead] = useState<Read | null>(null);
  // Replaced after every write of the stored days.
  const written = usePrayerTimesStore((s) => s.twoWeeksTimings);

  useEffect(() => {
    if (key === null) return;
    let live = true;
    void PrayerTimesDB.getPrayerTimesByDate(key)
      .catch((error: unknown) => {
        log.e(
          "Read",
          `stored day ${key} did not load`,
          error instanceof Error ? error : new Error(String(error))
        );
        return null;
      })
      .then((day) => {
        if (live) setRead({ key, day });
      });
    return () => {
      live = false;
    };
  }, [key, written]);

  return read !== null && read.key === key ? read.day : undefined;
};
