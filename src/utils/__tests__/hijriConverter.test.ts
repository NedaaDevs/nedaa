import { HIJRI_YEAR_MAX, HIJRI_YEAR_MIN } from "@/constants/Hijri";
import { DATE_PART } from "@/constants/HijriConverter";
import { gregorianOf, hijriCalendarModel } from "@/test-helpers/hijriCalendarModel";
import { hijriDateRaw } from "@/test-helpers/hijriDateRoute";
import {
  daysInGregorianMonth,
  gregorianOfHijri,
  hijriDateParams,
  hijriOfGregorian,
  hijriRange,
  isTableYear,
  readHijriDateParams,
  withDatePart,
} from "@/utils/hijriConverter";

jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel,
}));

const ymd = (date: Date) => ({
  year: date.getFullYear(),
  month: date.getMonth() + 1,
  day: date.getDate(),
});

describe("gregorianOfHijri", () => {
  it("gives the calculated day with no offset", () => {
    expect(ymd(gregorianOfHijri({ year: 1448, month: 6, day: 14 }, 0))).toEqual(
      ymd(gregorianOf(1448, 6, 14))
    );
  });

  it("lands a day earlier with an offset of plus one", () => {
    const calculated = gregorianOf(1448, 6, 14);
    expect(ymd(gregorianOfHijri({ year: 1448, month: 6, day: 14 }, 1))).toEqual(
      ymd(new Date(calculated.getFullYear(), calculated.getMonth(), calculated.getDate() - 1))
    );
  });
});

describe("hijriOfGregorian", () => {
  it("reads back the Hijri date a Gregorian day falls on", () => {
    expect(hijriOfGregorian(ymd(gregorianOf(1448, 6, 14)), 0)).toEqual({
      year: 1448,
      month: 6,
      day: 14,
    });
  });

  it("adds the offset to the calculated date", () => {
    expect(hijriOfGregorian(ymd(gregorianOf(1448, 6, 14)), 1)).toEqual({
      year: 1448,
      month: 6,
      day: 15,
    });
  });

  it("undoes gregorianOfHijri under every offset", () => {
    const hijri = { year: 1448, month: 7, day: 1 };
    for (const offset of [-5, -1, 0, 1, 5]) {
      expect(hijriOfGregorian(ymd(gregorianOfHijri(hijri, offset)), offset)).toEqual(hijri);
    }
  });
});

describe("hijriRange", () => {
  const lastLength = hijriCalendarModel.getDaysInMonth(12, HIJRI_YEAR_MAX);
  const tableFirst = gregorianOf(HIJRI_YEAR_MIN, 1, 1);
  const tableLast = gregorianOf(HIJRI_YEAR_MAX, 12, lastLength);
  const shifted = (date: Date, days: number) =>
    ymd(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));

  it("spans 1 Muharram of the first year to the last day of the last year", () => {
    const { first, last } = hijriRange(0);
    expect(ymd(first)).toEqual(ymd(tableFirst));
    expect(ymd(last)).toEqual(ymd(tableLast));
  });

  it("drops the last day under a plus offset, which shows it in the year after", () => {
    const { first, last } = hijriRange(1);
    expect(ymd(first)).toEqual(ymd(tableFirst));
    expect(ymd(last)).toEqual(shifted(tableLast, -1));
  });

  it("drops the first day under a minus offset, which shows it in the year before", () => {
    const { first, last } = hijriRange(-2);
    expect(ymd(first)).toEqual(shifted(tableFirst, 2));
    expect(ymd(last)).toEqual(ymd(tableLast));
  });
});

describe("isTableYear", () => {
  it.each([
    [HIJRI_YEAR_MIN - 1, false],
    [HIJRI_YEAR_MIN, true],
    [HIJRI_YEAR_MAX, true],
    [HIJRI_YEAR_MAX + 1, false],
  ])("year %i is in the table: %s", (year, inRange) => {
    expect(isTableYear(year)).toBe(inRange);
  });
});

describe("daysInGregorianMonth", () => {
  it.each([
    [2026, 2, 28],
    [2028, 2, 29],
    [2026, 11, 30],
    [2026, 12, 31],
  ])("%i-%i has %i days", (year, month, days) => {
    expect(daysInGregorianMonth(year, month)).toBe(days);
  });
});

describe("withDatePart", () => {
  const daysIn = (_year: number, month: number) => (month === 2 ? 29 : 30);

  it("sets the day as given", () => {
    expect(withDatePart({ year: 1448, month: 1, day: 10 }, DATE_PART.DAY, 30, daysIn)).toEqual({
      date: { year: 1448, month: 1, day: 30 },
      clamped: false,
    });
  });

  it("moves a 30th to the last day of a shorter month and says so", () => {
    expect(withDatePart({ year: 1448, month: 1, day: 30 }, DATE_PART.MONTH, 2, daysIn)).toEqual({
      date: { year: 1448, month: 2, day: 29 },
      clamped: true,
    });
  });

  it("keeps a day the new month has", () => {
    expect(withDatePart({ year: 1448, month: 1, day: 12 }, DATE_PART.YEAR, 1449, daysIn)).toEqual({
      date: { year: 1449, month: 1, day: 12 },
      clamped: false,
    });
  });
});

describe("the date params", () => {
  it("round-trip a date", () => {
    const date = { year: 1448, month: 6, day: 14 };
    expect(readHijriDateParams(hijriDateParams(date))).toEqual(date);
  });

  it("read nothing when a part is missing", () => {
    expect(readHijriDateParams(hijriDateRaw({ year: 1448 }))).toBeNull();
  });

  it.each([
    ["a year outside the table", { year: HIJRI_YEAR_MAX + 1, month: 1, day: 1 }],
    ["month 13", { year: 1448, month: 13, day: 1 }],
    ["day 0", { year: 1448, month: 1, day: 0 }],
    ["a day the month lacks", { year: 1448, month: 2, day: 30 }],
    ["a fraction", { year: 1448, month: "1.5", day: 1 }],
    ["text", { year: "next", month: 1, day: 1 }],
  ])("read nothing for %s", (_name, parts) => {
    expect(readHijriDateParams(hijriDateRaw(parts))).toBeNull();
  });

  it("read the first value of a repeated param", () => {
    expect(readHijriDateParams(hijriDateRaw({ year: ["1448", "1449"], month: 6, day: 1 }))).toEqual(
      {
        year: 1448,
        month: 6,
        day: 1,
      }
    );
  });
});
