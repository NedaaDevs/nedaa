import { RAMADAN_MONTH } from "@/constants/Hijri";
import { gregorianOf, hijriCalendarModel } from "@/test-helpers/hijriCalendarModel";
import { HIJRI_NO_OFFSET } from "@/utils/hijriAdjustment";
import { hijriDateAt, isRamadanAt } from "@/utils/hijriDay";

jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel,
}));

const TZ = "UTC";
const YEAR = 1448;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayBefore = (date: Date) => new Date(date.getTime() - DAY_MS);
const lastOfRamadan = gregorianOf(
  YEAR,
  RAMADAN_MONTH,
  hijriCalendarModel.getDaysInMonth(RAMADAN_MONTH, YEAR)
);
const firstOfRamadan = gregorianOf(YEAR, RAMADAN_MONTH, 1);

describe("hijriDateAt", () => {
  it("moves the calendar's date by the saved correction", () => {
    expect(hijriDateAt(firstOfRamadan, TZ, HIJRI_NO_OFFSET)).toEqual({
      year: YEAR,
      month: RAMADAN_MONTH,
      day: 1,
    });
    expect(hijriDateAt(firstOfRamadan, TZ, 1)).toEqual({
      year: YEAR,
      month: RAMADAN_MONTH,
      day: 2,
    });
  });
});

describe("isRamadanAt", () => {
  it("holds from the first of Ramadan to its last day", () => {
    expect(isRamadanAt(dayBefore(firstOfRamadan), TZ, HIJRI_NO_OFFSET)).toBe(false);
    expect(isRamadanAt(firstOfRamadan, TZ, HIJRI_NO_OFFSET)).toBe(true);
    expect(isRamadanAt(lastOfRamadan, TZ, HIJRI_NO_OFFSET)).toBe(true);
    expect(isRamadanAt(new Date(lastOfRamadan.getTime() + DAY_MS), TZ, HIJRI_NO_OFFSET)).toBe(
      false
    );
  });

  // A +1 correction starts the month a day sooner by the phone's calendar.
  it("follows the saved correction", () => {
    expect(isRamadanAt(dayBefore(firstOfRamadan), TZ, 1)).toBe(true);
    expect(isRamadanAt(lastOfRamadan, TZ, 1)).toBe(false);
    expect(isRamadanAt(firstOfRamadan, TZ, -1)).toBe(false);
  });

  // Android's calendar throws on a zone it does not know; a caption must not.
  it("counts a date the calendar cannot read as not Ramadan", () => {
    jest.spyOn(hijriCalendarModel, "fromTimestamp").mockImplementationOnce(() => {
      throw new Error("Unknown time-zone ID");
    });

    expect(isRamadanAt(firstOfRamadan, "Nowhere/Unknown", HIJRI_NO_OFFSET)).toBe(false);
  });
});
