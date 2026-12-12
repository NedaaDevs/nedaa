import { useStoredDays } from "@/hooks/useStoredDays";
import { useTodayClock } from "@/hooks/useTodayClock";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { cardDayAt, storedDayList } from "@/utils/phase";

type CardDay = {
  now: Date;
  /** The day the cards show: today's date; null until times load. */
  day: DayPrayerTimes | null;
  /** The stored day before it, whose Isha starts the night before Fajr. */
  previous: DayPrayerTimes | null;
  /** The stored day after it, whose Fajr is next once its Isha is in. */
  following: DayPrayerTimes | null;
};

/**
 * Today's clock and the day its prayer cards show, with the days either side.
 * The cards follow the date; the sky, the bowl and Other Times keep the night
 * with the day whose Isha began it (useShownDay).
 */
export const useCardDay = (): CardDay => {
  const now = useTodayClock();
  const days = useStoredDays();
  // The store rolls its days on launch or foreground, not at midnight.
  const day = cardDayAt(now, days) ?? days.today ?? null;
  const stored = storedDayList(days);
  const at = day ? stored.indexOf(day) : -1;
  return {
    now,
    day,
    previous: at > 0 ? stored[at - 1] : null,
    following: at >= 0 ? (stored[at + 1] ?? null) : null,
  };
};
