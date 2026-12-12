import { addDays, parseISO } from "date-fns";

import { RAMADAN_MONTH } from "@/constants/Hijri";
import { OTHER_TIMING, PRAYER_ID, TODAY_NIGHT_TIMES } from "@/constants/Prayer";
import { AppLocale } from "@/enums/app";
import { UTC_DAY } from "@/test-helpers/prayerDay";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { HijriNative, formatPrayerTime } from "@/utils/date";
import { HIJRI_NO_OFFSET } from "@/utils/hijriAdjustment";
import { leadOtherTime, todayOtherTimes } from "@/utils/todayOtherTimes";

const mockRamadanDates: string[] = [];

jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: { fromTimestamp: jest.fn(), addDays: jest.fn() },
}));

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

describe("leadOtherTime", () => {
  const HIJRI_DAY = { year: 1448, day: 1 };
  // The local dates, in the zone asked about, that the fake calendar puts in Ramadan.
  const fasts = (...dates: string[]) => mockRamadanDates.splice(0, Infinity, ...dates);

  const nextDay = (day: DayPrayerTimes): DayPrayerTimes => {
    const shift = (iso: string) => addDays(parseISO(iso), 1).toISOString();
    return {
      ...day,
      date: day.date + 1,
      timings: mapValues(day.timings, shift),
      otherTimings: mapValues(day.otherTimings, shift),
    };
  };
  // en-CA writes a date as YYYY-MM-DD.
  const localDate = (moment: Date, timeZone: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone }).format(moment);
  const mapValues = <T extends Record<string, string>>(record: T, fn: (value: string) => string) =>
    Object.fromEntries(Object.entries(record).map(([key, value]) => [key, fn(value)])) as T;

  const TODAY = UTC_DAY;
  const TOMORROW = nextDay(UTC_DAY);
  const AFTER_ISHA = new Date("2026-09-23T21:00:00.000Z");
  const PAST_MIDNIGHT = new Date("2026-09-24T01:00:00.000Z");
  const AFTERNOON = new Date("2026-09-23T14:00:00.000Z");
  const sunrise = {
    name: OTHER_TIMING.SUNRISE,
    at: TODAY.otherTimings[OTHER_TIMING.SUNRISE],
    timezone: TODAY.timezone,
  };
  const imsak = {
    name: OTHER_TIMING.IMSAK,
    at: TOMORROW.otherTimings[OTHER_TIMING.IMSAK],
    timezone: TOMORROW.timezone,
  };

  beforeEach(() => {
    jest
      .mocked(HijriNative.fromTimestamp)
      .mockImplementation((seconds: number, timezone: string) => {
        // hijri-native throws on a timestamp that is no number.
        if (!Number.isFinite(seconds)) throw new Error("Timestamp must be a finite number");
        return {
          ...HIJRI_DAY,
          month: mockRamadanDates.includes(localDate(new Date(seconds * 1000), timezone))
            ? RAMADAN_MONTH
            : RAMADAN_MONTH - 1,
        };
      });
  });

  // The store checks only that a time is a string, so a malformed one stays.
  it("leads with sunrise when the stored Imsak is no time", () => {
    fasts("2026-09-23", "2026-09-24");
    const unreadable = {
      ...TOMORROW,
      otherTimings: { ...TOMORROW.otherTimings, [OTHER_TIMING.IMSAK]: "not a time" },
    };

    expect(leadOtherTime(TODAY, unreadable, AFTER_ISHA, HIJRI_NO_OFFSET)).toEqual(sunrise);
  });

  it("leads with sunrise outside Ramadan", () => {
    fasts();
    expect(leadOtherTime(TODAY, TOMORROW, AFTER_ISHA, HIJRI_NO_OFFSET)).toEqual(sunrise);
  });

  it("leads with the coming Imsak from Isha until Fajr in Ramadan", () => {
    fasts("2026-09-23", "2026-09-24");
    expect(leadOtherTime(TODAY, TOMORROW, AFTER_ISHA, HIJRI_NO_OFFSET)).toEqual(imsak);
    expect(leadOtherTime(TODAY, TOMORROW, PAST_MIDNIGHT, HIJRI_NO_OFFSET)).toEqual(imsak);
  });

  it("keeps sunrise through a Ramadan day", () => {
    fasts("2026-09-23", "2026-09-24");
    expect(leadOtherTime(TODAY, TOMORROW, AFTERNOON, HIJRI_NO_OFFSET)).toEqual(sunrise);
  });

  // The night's Imsak starts the next day's fast, so that day decides.
  it("names the first fast's Imsak on the night before it, and none after the last", () => {
    fasts("2026-09-24");
    expect(leadOtherTime(TODAY, TOMORROW, AFTER_ISHA, HIJRI_NO_OFFSET)).toEqual(imsak);

    fasts("2026-09-23");
    expect(leadOtherTime(TODAY, TOMORROW, AFTER_ISHA, HIJRI_NO_OFFSET)).toEqual(sunrise);
  });

  it("keeps sunrise when the next day is not stored", () => {
    fasts("2026-09-23", "2026-09-24");
    expect(leadOtherTime(TODAY, null, AFTER_ISHA, HIJRI_NO_OFFSET)).toEqual(sunrise);
  });

  // Auckland is UTC+12 here: 04:30 on 24 September is 16:30 on the 23rd in UTC.
  it("reads the fast's day in the next day's own zone, not in UTC", () => {
    const today: DayPrayerTimes = {
      ...UTC_DAY,
      timezone: "Pacific/Auckland",
      timings: { ...UTC_DAY.timings, [PRAYER_ID.ISHA]: "2026-09-23T07:30:00.000Z" },
    };
    const tomorrow: DayPrayerTimes = {
      ...today,
      date: 20260924,
      otherTimings: { ...UTC_DAY.otherTimings, [OTHER_TIMING.IMSAK]: "2026-09-23T16:30:00.000Z" },
    };
    fasts("2026-09-24");

    expect(
      leadOtherTime(today, tomorrow, new Date("2026-09-23T10:00:00.000Z"), HIJRI_NO_OFFSET)
    ).toEqual({
      name: OTHER_TIMING.IMSAK,
      at: "2026-09-23T16:30:00.000Z",
      timezone: "Pacific/Auckland",
    });
  });
});
