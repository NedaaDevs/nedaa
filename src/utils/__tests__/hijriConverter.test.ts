import { HIJRI_YEAR_MAX, HIJRI_YEAR_MIN } from "@/constants/Hijri";
import { DATE_PART } from "@/constants/HijriConverter";
import { gregorianOf, hijriCalendarModel } from "@/test-helpers/hijriCalendarModel";
import { hijriDateRaw } from "@/test-helpers/hijriDateRoute";
import {
  daysInGregorianMonth,
  gregorianOfHijri,
  hijriDateParams,
  hijriDayOfGregorian,
  hijriOfGregorian,
  hijriRange,
  isTableYear,
  readHijriDateParams,
  withDatePart,
  isSameDay,
  yearOfMonthStep,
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

describe("hijriDayOfGregorian", () => {
  const lengthOf = (year: number, month: number) => hijriCalendarModel.getDaysInMonth(month, year);
  const dayAfter = (date: Date, days = 1) =>
    ymd(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));

  // Each edge: a Hijri day as shown, and the shown day after it.
  const edges = [
    {
      name: "a month's last day",
      hijri: { year: 1447, month: 9, day: lengthOf(1447, 9) },
      next: { year: 1447, month: 10, day: 1 },
    },
    {
      name: "the next month's last day",
      hijri: { year: 1447, month: 10, day: lengthOf(1447, 10) },
      next: { year: 1447, month: 11, day: 1 },
    },
    {
      name: "a year's last day",
      hijri: { year: 1447, month: 12, day: lengthOf(1447, 12) },
      next: { year: 1448, month: 1, day: 1 },
    },
  ];
  const cases = edges.flatMap((edge) =>
    [-1, 0, 1].map((offset) => [edge.name, offset, edge.hijri, edge.next] as const)
  );

  it.each(cases)("steps over %s under an offset of %i", (_name, offset, hijri, next) => {
    const gregorian = gregorianOfHijri(hijri, offset);
    expect(hijriDayOfGregorian(ymd(gregorian), offset)).toEqual(hijri);
    expect(hijriDayOfGregorian(dayAfter(gregorian), offset)).toEqual(next);
  });

  // An offset moves the shown date off the table's own first or last day.
  const tableFirst = { year: HIJRI_YEAR_MIN, month: 1, day: 1 };
  const tableLast = {
    year: HIJRI_YEAR_MAX,
    month: 12,
    day: hijriCalendarModel.getDaysInMonth(12, HIJRI_YEAR_MAX),
  };

  it.each([-1, 0, 1])("gives the table's first and last days under an offset of %i", (offset) => {
    const { first, last } = hijriRange(offset);
    expect(hijriDayOfGregorian(ymd(first), offset)).toEqual(
      hijriCalendarModel.addDays(tableFirst, Math.max(offset, 0))
    );
    expect(hijriDayOfGregorian(ymd(last), offset)).toEqual(
      hijriCalendarModel.addDays(tableLast, Math.min(offset, 0))
    );
  });

  it.each([-1, 0, 1])(
    "gives nothing past either end of the table under an offset of %i",
    (offset) => {
      const { first, last } = hijriRange(offset);
      expect(hijriDayOfGregorian(dayAfter(first, -1), offset)).toBeNull();
      expect(hijriDayOfGregorian(dayAfter(last), offset)).toBeNull();
    }
  );

  it("opens the table on 1 Muharram of its first year", () => {
    expect(hijriDayOfGregorian(ymd(hijriRange(0).first), 0)).toEqual({
      year: HIJRI_YEAR_MIN,
      month: 1,
      day: 1,
    });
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

describe("yearOfMonthStep", () => {
  const MONTHS = 12;
  const YEARS = { min: 2000, max: 2077 };
  it.each([
    ["up past December", { year: 2026, month: 12, day: 24 }, 1, 2027],
    ["back past January", { year: 2027, month: 1, day: 24 }, 12, 2026],
    ["up inside the year", { year: 2026, month: 11, day: 24 }, 12, 2026],
    ["back inside the year", { year: 2026, month: 2, day: 1 }, 1, 2026],
    ["up from January", { year: 2026, month: 1, day: 1 }, 2, 2026],
    ["back from December", { year: 2026, month: 12, day: 31 }, 11, 2026],
  ])("keeps the year right on a step %s", (_case, from, month, year) => {
    expect(yearOfMonthStep(from, month, MONTHS, YEARS)).toBe(year);
  });

  it.each([
    ["up past December of the last year", { year: YEARS.max, month: 12, day: 1 }, 1],
    ["back past January of the first year", { year: YEARS.min, month: 1, day: 1 }, 12],
  ])("has no step %s", (_case, from, month) => {
    expect(yearOfMonthStep(from, month, MONTHS, YEARS)).toBeNull();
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

describe("isSameDay", () => {
  it.each([
    ["the same day", { year: 1448, month: 6, day: 28 }, true],
    ["another day", { year: 1448, month: 6, day: 27 }, false],
    ["another month", { year: 1448, month: 7, day: 28 }, false],
    ["another year", { year: 1447, month: 6, day: 28 }, false],
  ])("is %s: %o", (_, other, same) => {
    expect(isSameDay({ year: 1448, month: 6, day: 28 }, other)).toBe(same);
  });
});
