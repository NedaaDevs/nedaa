import { RAMADAN_MONTH } from "@/constants/Hijri";
import { gregorianOf, hijriCalendarModel } from "@/test-helpers/hijriCalendarModel";
import { HIJRI_NO_OFFSET } from "@/utils/hijriAdjustment";
import { hijriDateAt, hijriDateAtPlace, isRamadanAt } from "@/utils/hijriDay";

jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: jest.requireActual("@/test-helpers/hijriCalendarModel").hijriCalendarModel,
}));
const mockLogWarn = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ i: jest.fn(), w: (...args: unknown[]) => mockLogWarn(...args), e: jest.fn() }),
  },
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

  // Android's calendar throws on a zone it does not know.
  it("reads a place zone the calendar cannot read on the phone's zone", () => {
    jest.spyOn(hijriCalendarModel, "fromTimestamp").mockImplementationOnce(() => {
      throw new Error("Unknown time-zone ID");
    });

    expect(isRamadanAt(firstOfRamadan, "Nowhere/Unknown", HIJRI_NO_OFFSET)).toBe(true);
  });
});

describe("hijriDateAtPlace", () => {
  // The calendar throws on these zones and reads every other.
  const UNREAD = ["Nowhere/First", "Nowhere/Second", "Nowhere/Third"];
  const read = hijriCalendarModel.fromTimestamp;

  beforeEach(() =>
    jest.spyOn(hijriCalendarModel, "fromTimestamp").mockImplementation((seconds, timezone) => {
      if (timezone && UNREAD.includes(timezone)) throw new Error("Unknown time-zone ID");
      return read(seconds, timezone);
    })
  );
  beforeEach(() => mockLogWarn.mockClear());
  afterEach(() => jest.restoreAllMocks());

  it("logs each zone it cannot read once", () => {
    hijriDateAtPlace(firstOfRamadan, UNREAD[0], HIJRI_NO_OFFSET);
    hijriDateAtPlace(lastOfRamadan, UNREAD[0], HIJRI_NO_OFFSET);
    expect(mockLogWarn).toHaveBeenCalledTimes(1);

    hijriDateAtPlace(firstOfRamadan, UNREAD[1], HIJRI_NO_OFFSET);
    expect(mockLogWarn).toHaveBeenCalledTimes(2);
  });

  // A zone names a region, and the calendar's error repeats it.
  it("keeps the zone out of the line", () => {
    jest.spyOn(hijriCalendarModel, "fromTimestamp").mockImplementationOnce(() => {
      throw new Error("Unknown time-zone ID: Asia/Riyadh");
    });

    hijriDateAtPlace(firstOfRamadan, "Asia/Riyadh", HIJRI_NO_OFFSET);

    expect(mockLogWarn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockLogWarn.mock.calls)).not.toMatch(/asia|riyadh/i);
  });

  // hijri-native throws on a timestamp that is no number, in any zone.
  it("does not count a moment that is no time against the zone", () => {
    const noTime = new Date(Number.NaN);

    expect(isRamadanAt(noTime, UNREAD[2], HIJRI_NO_OFFSET)).toBe(false);
    expect(() => hijriDateAtPlace(noTime, UNREAD[2], HIJRI_NO_OFFSET)).toThrow();
    expect(mockLogWarn).not.toHaveBeenCalled();

    hijriDateAtPlace(firstOfRamadan, UNREAD[2], HIJRI_NO_OFFSET);
    expect(mockLogWarn).toHaveBeenCalledTimes(1);
  });

  it("logs nothing for a zone the calendar reads", () => {
    hijriDateAtPlace(firstOfRamadan, TZ, HIJRI_NO_OFFSET);
    expect(mockLogWarn).not.toHaveBeenCalled();
  });
});
