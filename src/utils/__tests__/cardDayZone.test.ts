/**
 * @jest-environment ./src/test-helpers/newYorkEnvironment.js
 */
// The phone sits in New York while the city is Riyadh: the cards turn at
// Riyadh's midnight, not the phone's.
import { PRAYER_ID } from "@/constants/Prayer";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { cardDayAt, type StoredDays } from "@/utils/phase";

const RIYADH = "Asia/Riyadh";

/** A Riyadh day (UTC+3), its prayers given as UTC instants. */
const riyadhDay = (date: number, utcDate: string, ishaUtc: string): DayPrayerTimes => ({
  date,
  timezone: RIYADH,
  timings: {
    [PRAYER_ID.FAJR]: `${utcDate}T01:30:00.000Z`,
    [PRAYER_ID.DHUHR]: `${utcDate}T09:00:00.000Z`,
    [PRAYER_ID.ASR]: `${utcDate}T12:20:00.000Z`,
    [PRAYER_ID.MAGHRIB]: `${utcDate}T15:05:00.000Z`,
    [PRAYER_ID.ISHA]: ishaUtc,
  },
  otherTimings: {} as DayPrayerTimes["otherTimings"],
});

const WEDNESDAY = riyadhDay(20260923, "2026-09-23", "2026-09-23T16:25:00.000Z");
const THURSDAY = riyadhDay(20260924, "2026-09-24", "2026-09-24T16:25:00.000Z");
const DAYS: StoredDays = { today: WEDNESDAY, tomorrow: THURSDAY };

describe("cardDayAt in a city zone apart from the phone's", () => {
  it("runs in a phone zone that is not the city's", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("America/New_York");
  });

  // 21:30 UTC is 00:30 Thursday in Riyadh and 17:30 Wednesday in New York.
  it("turns the cards at the city's midnight", () => {
    expect(cardDayAt(new Date("2026-09-23T21:30:00.000Z"), DAYS)).toBe(THURSDAY);
  });

  // 20:30 UTC is 23:30 Wednesday in Riyadh, though New York has not reached it.
  it("keeps the city's day before its midnight", () => {
    expect(cardDayAt(new Date("2026-09-23T20:30:00.000Z"), DAYS)).toBe(WEDNESDAY);
  });
});
