import { OTHER_TIMING, PRAYER_ID, TODAY_NIGHT_TIMES } from "@/constants/Prayer";
import { AppLocale } from "@/enums/app";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { formatPrayerTime } from "@/utils/date";
import { todayOtherTimes } from "@/utils/todayOtherTimes";

const dayWith = (sunset: string, maghrib: string, timezone = "Asia/Riyadh"): DayPrayerTimes => ({
  date: 20261208,
  timezone,
  timings: {
    [PRAYER_ID.FAJR]: "2026-12-08T02:05:00.000Z",
    [PRAYER_ID.DHUHR]: "2026-12-08T08:46:00.000Z",
    [PRAYER_ID.ASR]: "2026-12-08T11:47:00.000Z",
    [PRAYER_ID.MAGHRIB]: maghrib,
    [PRAYER_ID.ISHA]: "2026-12-08T15:36:00.000Z",
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: "2026-12-08T03:27:00.000Z",
    [OTHER_TIMING.SUNSET]: sunset,
    [OTHER_TIMING.IMSAK]: "2026-12-08T01:55:00.000Z",
    [OTHER_TIMING.MIDNIGHT]: "2026-12-08T20:06:00.000Z",
    [OTHER_TIMING.FIRST_THIRD]: "2026-12-08T18:06:00.000Z",
    [OTHER_TIMING.LAST_THIRD]: "2026-12-08T22:05:00.000Z",
  },
});

describe("todayOtherTimes", () => {
  it("lists the night in the order it comes, without sunrise", () => {
    const day = dayWith("2026-12-08T14:06:00.000Z", "2026-12-08T14:06:00.000Z");

    expect(todayOtherTimes(day)).toEqual([...TODAY_NIGHT_TIMES]);
  });

  it("leaves sunset out when it falls in Maghrib's minute", () => {
    const day = dayWith("2026-12-08T14:06:10.000Z", "2026-12-08T14:06:50.000Z");

    expect(todayOtherTimes(day)).not.toContain(OTHER_TIMING.SUNSET);
  });

  it("puts sunset first when Maghrib is set apart from it", () => {
    const day = dayWith("2026-12-08T14:06:00.000Z", "2026-12-08T14:10:00.000Z");

    expect(todayOtherTimes(day)).toEqual([OTHER_TIMING.SUNSET, ...TODAY_NIGHT_TIMES]);
  });

  // Sunset is listed exactly when its row would read differently from Maghrib's.
  it.each([
    ["Asia/Riyadh", "14:06:00", "14:06:59"],
    ["Asia/Riyadh", "14:06:59", "14:06:01"],
    ["Asia/Riyadh", "14:05:58", "14:06:02"],
    ["Asia/Riyadh", "14:06:02", "14:05:58"],
    ["Asia/Riyadh", "14:05:59", "14:06:00"],
    ["Asia/Kolkata", "12:35:57", "12:36:03"],
    ["Asia/Kathmandu", "12:20:30", "12:20:45"],
    ["Asia/Kathmandu", "12:20:59", "12:21:00"],
  ])("in %s, sunset %s against Maghrib %s", (timezone, sunsetAt, maghribAt) => {
    const sunset = `2026-12-08T${sunsetAt}.000Z`;
    const maghrib = `2026-12-08T${maghribAt}.000Z`;
    const shown = (iso: string) =>
      formatPrayerTime(iso, timezone, { locale: AppLocale.EN, use24HourTime: true });

    const listed = todayOtherTimes(dayWith(sunset, maghrib, timezone)).includes(
      OTHER_TIMING.SUNSET
    );

    expect(listed).toBe(shown(sunset) !== shown(maghrib));
  });
});
