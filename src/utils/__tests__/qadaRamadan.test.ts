import { deviceTimeZone, HijriNative, type HijriDate } from "@/utils/date";
import { recentRamadanYears } from "@/utils/qadaRamadan";

jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ w: jest.fn() }) },
}));

// Fake Hijri calendar: twelve 30-day months, 1 Muharram 1447 on 1 Jan 2026,
// one Hijri day per civil day in the zone asked for.
jest.mock("@/utils/date", () => {
  const DAY_MS = 86_400_000;
  const EPOCH = Date.UTC(2026, 0, 1);
  const serial = (d: HijriDate) => d.year * 360 + (d.month - 1) * 30 + (d.day - 1);
  const fromSerial = (n: number): HijriDate => {
    const year = Math.floor(n / 360);
    const rest = n - year * 360;
    return { year, month: Math.floor(rest / 30) + 1, day: (rest % 30) + 1 };
  };
  const start = serial({ year: 1447, month: 1, day: 1 });
  return {
    deviceTimeZone: () => "Asia/Riyadh",
    HijriNative: {
      fromTimestamp: (seconds: number, timezone: string) => {
        const { formatInTimeZone } = jest.requireActual("date-fns-tz");
        const civil = Date.parse(formatInTimeZone(seconds * 1000, timezone, "yyyy-MM-dd"));
        return fromSerial(start + Math.round((civil - EPOCH) / DAY_MS));
      },
      addDays: (d: HijriDate, n: number) => fromSerial(serial(d) + n),
    },
  };
});

/** Noon UTC on the civil day that is this Hijri day of 1447 in the fake calendar. */
const noonOn = (month: number, day: number) =>
  new Date(Date.UTC(2026, 0, 1 + (month - 1) * 30 + (day - 1), 12));

const years = (now: Date, timezone = "UTC", hijriDaysOffset = 0) =>
  recentRamadanYears({ now, timezone, hijriDaysOffset });

describe("the two Ramadans a batch can name", () => {
  it("are last year's and the one before until 1 Ramadan", () => {
    expect(years(noonOn(8, 30))).toEqual([1446, 1445]);
  });

  it("start with this year's Ramadan from 1 Ramadan", () => {
    expect(years(noonOn(9, 1))).toEqual([1447, 1446]);
  });

  it("stay on this year's Ramadan past 1 Shawwal", () => {
    expect(years(noonOn(9, 30))).toEqual([1447, 1446]);
    expect(years(noonOn(10, 1))).toEqual([1447, 1446]);
  });

  it("turn at midnight in the place, not in UTC", () => {
    // 22:00 UTC on 30 Sha'ban is already 1 Ramadan in Riyadh, three hours ahead.
    const lateEvening = new Date(noonOn(8, 30).getTime() + 10 * 3_600_000);
    expect(years(lateEvening, "UTC")).toEqual([1446, 1445]);
    expect(years(lateEvening, "Asia/Riyadh")).toEqual([1447, 1446]);
  });

  it("follow the user's Hijri adjustment", () => {
    expect(years(noonOn(8, 30), "UTC", 1)).toEqual([1447, 1446]);
    expect(years(noonOn(9, 1), "UTC", -1)).toEqual([1446, 1445]);
  });

  // Android's calendar throws on a zone its time-zone data lacks.
  it("follow the phone's zone when the calendar cannot read the place's", () => {
    const unread = "America/Ciudad_Juarez";
    const read = HijriNative.fromTimestamp;
    jest.spyOn(HijriNative, "fromTimestamp").mockImplementation((seconds, timezone) => {
      if (timezone === unread) throw new Error("Unknown time-zone ID");
      return read(seconds, timezone);
    });
    const lateEvening = new Date(noonOn(8, 30).getTime() + 10 * 3_600_000);

    expect(years(lateEvening, unread)).toEqual(years(lateEvening, deviceTimeZone()));
    expect(years(lateEvening, unread)).toEqual([1447, 1446]);
  });
});
