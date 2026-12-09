import { addMinutes, parseISO } from "date-fns";

import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { duhaWindow, otherTimingTime, timeInWindow } from "@/utils/otherTimingCalculations";

const SUNRISE = "2026-12-08T03:27:00.000Z";
const DHUHR = "2026-12-08T08:46:00.000Z";
const MIDNIGHT = "2026-12-08T20:06:00.000Z";

const DAY: DayPrayerTimes = {
  date: 20261208,
  timezone: "Asia/Riyadh",
  timings: {
    [PRAYER_ID.FAJR]: "2026-12-08T02:05:00.000Z",
    [PRAYER_ID.DHUHR]: DHUHR,
    [PRAYER_ID.ASR]: "2026-12-08T11:47:00.000Z",
    [PRAYER_ID.MAGHRIB]: "2026-12-08T14:06:00.000Z",
    [PRAYER_ID.ISHA]: "2026-12-08T15:36:00.000Z",
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: SUNRISE,
    [OTHER_TIMING.SUNSET]: "2026-12-08T14:06:00.000Z",
    [OTHER_TIMING.IMSAK]: "2026-12-08T01:55:00.000Z",
    [OTHER_TIMING.MIDNIGHT]: MIDNIGHT,
    [OTHER_TIMING.FIRST_THIRD]: "2026-12-08T18:06:00.000Z",
    [OTHER_TIMING.LAST_THIRD]: "2026-12-08T22:05:00.000Z",
  },
};

const ISHRAQ = addMinutes(parseISO(SUNRISE), 15);

// Duha's hour and minute are on the phone's clock, so tests read it.
const atLocal = (from: Date, hours: number, minute: number) => {
  const shifted = new Date(from);
  shifted.setHours(from.getHours() + hours, minute, 0, 0);
  return { hour: shifted.getHours(), minute, at: shifted };
};

describe("duhaWindow", () => {
  it("runs from Ishraq to Dhuhr", () => {
    expect(duhaWindow(DAY)).toEqual({ start: ISHRAQ, end: parseISO(DHUHR) });
  });

  it("is null without sunrise", () => {
    expect(duhaWindow({ ...DAY, otherTimings: { ...DAY.otherTimings, sunrise: "" } })).toBeNull();
  });
});

describe("otherTimingTime", () => {
  it("puts Ishraq 15 minutes after sunrise", () => {
    expect(otherTimingTime(OTHER_TIMING.ISHRAQ, DAY)).toEqual(ISHRAQ);
  });

  it("puts Duha a quarter into the forenoon when no time is chosen", () => {
    const sunrise = parseISO(SUNRISE).getTime();
    const quarter = (parseISO(DHUHR).getTime() - sunrise) / 4;

    expect(otherTimingTime(OTHER_TIMING.DUHA, DAY)).toEqual(new Date(sunrise + quarter));
  });

  it("keeps a chosen Duha time inside the window", () => {
    const chosen = atLocal(ISHRAQ, 1, 30);

    expect(otherTimingTime(OTHER_TIMING.DUHA, DAY, chosen)).toEqual(chosen.at);
  });

  it("moves a Duha time before Ishraq up to Ishraq", () => {
    const early = atLocal(ISHRAQ, -1, 0);

    expect(otherTimingTime(OTHER_TIMING.DUHA, DAY, early)).toEqual(ISHRAQ);
  });

  it("moves a Duha time after Dhuhr back to Dhuhr", () => {
    const late = atLocal(parseISO(DHUHR), 1, 0);

    expect(otherTimingTime(OTHER_TIMING.DUHA, DAY, late)).toEqual(parseISO(DHUHR));
  });

  it("reads the night times from the day", () => {
    expect(otherTimingTime(OTHER_TIMING.MIDNIGHT, DAY)).toEqual(parseISO(MIDNIGHT));
  });
});

describe("a window that passes midnight on the phone's clock", () => {
  // Built on the phone's own clock, so the window crosses midnight in any zone.
  const ishraq = new Date(2026, 11, 7, 22, 42);
  const dhuhr = new Date(2026, 11, 8, 3, 46);
  const night: DayPrayerTimes = {
    ...DAY,
    timings: { ...DAY.timings, [PRAYER_ID.DHUHR]: dhuhr.toISOString() },
    otherTimings: {
      ...DAY.otherTimings,
      [OTHER_TIMING.SUNRISE]: addMinutes(ishraq, -15).toISOString(),
    },
  };

  it("moves an hour past Dhuhr back to Dhuhr", () => {
    expect(otherTimingTime(OTHER_TIMING.DUHA, night, { hour: 4, minute: 0 })).toEqual(dhuhr);
  });

  it("puts an hour after midnight on the next day", () => {
    expect(otherTimingTime(OTHER_TIMING.DUHA, night, { hour: 1, minute: 30 })).toEqual(
      new Date(2026, 11, 8, 1, 30)
    );
  });

  it("finds the hours on both sides of midnight inside the window", () => {
    const window = { start: ishraq, end: dhuhr };

    expect(timeInWindow(window, 23, 0).inside).toBe(true);
    expect(timeInWindow(window, 3, 30).inside).toBe(true);
    expect(timeInWindow(window, 9, 0).inside).toBe(false);
  });
});
