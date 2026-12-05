import { HijriNative } from "@/utils/date";
import { MOON_PHASE, SIGHTING_DAY, type MoonPhaseId } from "@/constants/MoonPhase";
import {
  hijriDayAt,
  isSightingDay,
  litFraction,
  moonPath,
  moonPhaseFor,
  moonPhaseOfDay,
  moonTilt,
} from "@/utils/moonPhase";

jest.mock("@/utils/date", () => ({
  HijriNative: {
    fromTimestamp: jest.fn(() => ({ year: 1448, month: 4, day: 12 })),
    addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
  },
}));

/** The two arcs of a moon path: the lit limb, then the terminator. */
const arcsOf = (path: string) => {
  const arcs = [...path.matchAll(/A ([\d.]+) ([\d.]+) 0 0 ([01])/g)];
  return arcs.map(([, rx, , sweep]) => ({ rx: Number(rx), sweep: Number(sweep) }));
};

describe("moonPhaseFor", () => {
  it.each([
    ["a thin crescent", 1, 0, 0.1],
    ["full", 15, 0.45, 0.55],
    ["a thin waning crescent", 29, 0.9, 1],
    ["the last, near new", 30, 0.95, 1],
  ])("reads Hijri day %s as %s", (_name, day, low, high) => {
    const phase = moonPhaseFor(day);

    expect(phase).toBeGreaterThan(low);
    expect(phase).toBeLessThan(high);
  });

  // A 30-day month must not wrap back to a waxing crescent on its last night.
  it("moves forward through every day of a month", () => {
    const phases = Array.from({ length: 30 }, (_, i) => moonPhaseFor(i + 1));

    phases.slice(1).forEach((phase, i) => expect(phase).toBeGreaterThan(phases[i]));
  });
});

describe("moonPath", () => {
  const R = 20;

  // Past the quarter the terminator bows away from the limb, filling the disc.
  it("draws the full moon as the whole disc", () => {
    const [limb, terminator] = arcsOf(moonPath(50, 50, R, 0.5, false));

    expect(terminator.rx).toBeCloseTo(R);
    expect(terminator.sweep).toBe(limb.sweep);
  });

  it("draws the quarter moon with a straight terminator", () => {
    const [, terminator] = arcsOf(moonPath(50, 50, R, 0.25, false));

    expect(terminator.rx).toBeCloseTo(0);
  });

  it("bows the terminator toward the lit limb for a crescent", () => {
    const [limb, terminator] = arcsOf(moonPath(50, 50, R, 0.1, false));

    expect(terminator.sweep).not.toBe(limb.sweep);
  });

  // The lit limb faces the sun: where it set if waxing, where it rises if waning.
  it.each([
    ["waxing, left to right", 0.1, false, 1],
    ["waxing, right to left", 0.1, true, 0],
    ["waning, left to right", 0.9, false, 0],
    ["waning, right to left", 0.9, true, 1],
  ])("lights the correct side when %s", (_name, phase, isRTL, limbSweep) => {
    const [limb] = arcsOf(moonPath(50, 50, R, phase, isRTL));

    expect(limb.sweep).toBe(limbSweep);
  });
});

describe("hijriDayAt", () => {
  const NOW = new Date("2026-09-23T20:00:00.000Z");

  // hijri-native reads Unix seconds; milliseconds land millennia out.
  it("asks for the date in Unix seconds", () => {
    hijriDayAt(NOW, "Asia/Riyadh", 0);

    expect(HijriNative.fromTimestamp).toHaveBeenCalledWith(NOW.getTime() / 1000, "Asia/Riyadh");
  });

  it("applies the user's correction", () => {
    expect(hijriDayAt(NOW, "Asia/Riyadh", -1)).toBe(11);
  });
});

describe("litFraction", () => {
  it.each([
    [0, 0],
    [0.25, 0.5],
    [0.5, 1],
    [0.75, 0.5],
  ])("lights %s of the cycle as %s of the disc", (phase, lit) => {
    expect(litFraction(phase)).toBeCloseTo(lit);
  });
});

describe("moonTilt", () => {
  // The lit limb turns to the sun below the horizon: a young moon lies horns-up.
  it.each([
    ["waxing, right to left", 0.08, true, -1],
    ["waxing, left to right", 0.08, false, 1],
    ["waning, right to left", 0.92, true, 1],
    ["waning, left to right", 0.92, false, -1],
  ])("tilts toward the sun when %s", (_name, phase, isRTL, sign) => {
    expect(Math.sign(moonTilt(phase, isRTL, 38))).toBe(sign);
  });

  it("does not tilt a full moon, which has no direction", () => {
    expect(moonTilt(0.5, true, 38)).toBeCloseTo(0);
  });
});

describe("moonPhaseOfDay", () => {
  /** Each phase's days, as the calendar names them. */
  const DAYS: readonly [MoonPhaseId, number, number][] = [
    [MOON_PHASE.WAXING_CRESCENT, 1, 6],
    [MOON_PHASE.FIRST_QUARTER, 7, 8],
    [MOON_PHASE.WAXING_GIBBOUS, 9, 13],
    [MOON_PHASE.FULL, 14, 15],
    [MOON_PHASE.WANING_GIBBOUS, 16, 21],
    [MOON_PHASE.LAST_QUARTER, 22, 23],
    [MOON_PHASE.WANING_CRESCENT, 24, 28],
    [MOON_PHASE.NEW, 29, 30],
  ];
  const expected = DAYS.flatMap(([id, from, to]) =>
    Array.from({ length: to - from + 1 }, (_, i) => [from + i, id] as const)
  );

  it.each(expected)("names day %i of the month %s", (day, id) => {
    expect(moonPhaseOfDay(day)).toBe(id);
  });

  it("covers all thirty days and every phase", () => {
    expect(expected.map(([day]) => day)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(new Set(expected.map(([, id]) => id))).toEqual(new Set(Object.values(MOON_PHASE)));
  });

  it.each([0, 31, 1.5, Number.NaN])("refuses day %p, which no Hijri month has", (day) => {
    expect(() => moonPhaseOfDay(day)).toThrow(RangeError);
  });

  // Names come from the day table and shapes from the cycle fraction.
  const UNDER_HALF: readonly MoonPhaseId[] = [
    MOON_PHASE.WAXING_CRESCENT,
    MOON_PHASE.WANING_CRESCENT,
  ];
  const OVER_HALF: readonly MoonPhaseId[] = [MOON_PHASE.WAXING_GIBBOUS, MOON_PHASE.WANING_GIBBOUS];
  const FULL_LIT = 0.95;

  it.each(expected)("draws day %i to match its name, %s", (day, id) => {
    const lit = litFraction(moonPhaseFor(day));

    if (UNDER_HALF.includes(id)) expect(lit).toBeLessThan(0.5);
    if (OVER_HALF.includes(id)) expect(lit).toBeGreaterThan(0.5);
    if (id === MOON_PHASE.FULL) expect(lit).toBeGreaterThanOrEqual(FULL_LIT);
  });
});

describe("isSightingDay", () => {
  it("holds on the 29th only", () => {
    const days = Array.from({ length: 30 }, (_, i) => i + 1).filter(isSightingDay);

    expect(days).toEqual([SIGHTING_DAY]);
  });
});
