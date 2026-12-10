import { PHASE } from "@/constants/Phase";
import { OTHER_TIMING, PRAYER_ID, type PrayerId } from "@/constants/Prayer";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { BRIGHTNESS } from "@/constants/Palette";
import { focusCount } from "@/utils/focusCount";
import {
  cardDayAt,
  lightSpans,
  nextPhaseStart,
  PHASE_BRIGHTNESS,
  phaseAt,
  storedDayList,
  type StoredDays,
} from "@/utils/phase";

type DayTimes = Record<PrayerId | typeof OTHER_TIMING.SUNRISE, string>;

const TIMES: DayTimes = {
  [PRAYER_ID.FAJR]: "04:30",
  [OTHER_TIMING.SUNRISE]: "05:50",
  [PRAYER_ID.DHUHR]: "12:00",
  [PRAYER_ID.ASR]: "15:20",
  [PRAYER_ID.MAGHRIB]: "18:05",
  [PRAYER_ID.ISHA]: "19:25",
};

/** A day's times as the store holds them: ISO instants. */
const day = (date: string, times: DayTimes = TIMES): DayPrayerTimes => {
  const iso = (key: keyof DayTimes) => `${date}T${times[key]}:00.000Z`;
  return {
    date: Number(date.replaceAll("-", "")),
    timezone: "UTC",
    timings: {
      [PRAYER_ID.FAJR]: iso(PRAYER_ID.FAJR),
      [PRAYER_ID.DHUHR]: iso(PRAYER_ID.DHUHR),
      [PRAYER_ID.ASR]: iso(PRAYER_ID.ASR),
      [PRAYER_ID.MAGHRIB]: iso(PRAYER_ID.MAGHRIB),
      [PRAYER_ID.ISHA]: iso(PRAYER_ID.ISHA),
    },
    otherTimings: {
      [OTHER_TIMING.SUNRISE]: iso(OTHER_TIMING.SUNRISE),
    } as DayPrayerTimes["otherTimings"],
  };
};

const DAYS: StoredDays = {
  yesterday: day("2026-09-22"),
  today: day("2026-09-23"),
  tomorrow: day("2026-09-24", { ...TIMES, [PRAYER_ID.FAJR]: "04:31" }),
};
const at = (instant: string) => new Date(`${instant}:00.000Z`);

describe("phaseAt", () => {
  it.each([
    ["2026-09-23T00:10", PHASE.NIGHT],
    ["2026-09-23T04:29", PHASE.NIGHT],
    ["2026-09-23T04:30", PHASE.DAWN],
    ["2026-09-23T05:50", PHASE.DAY],
    ["2026-09-23T12:00", PHASE.DAY],
    ["2026-09-23T15:20", PHASE.ASR],
    ["2026-09-23T18:05", PHASE.MAGHRIB],
    ["2026-09-23T19:24", PHASE.MAGHRIB],
    ["2026-09-23T19:25", PHASE.NIGHT],
    ["2026-09-23T23:59", PHASE.NIGHT],
  ])("at %s it is %s", (instant, phase) => {
    expect(phaseAt(at(instant), DAYS)).toBe(phase);
  });

  // The store rolls its days only on launch or foreground, so "today" can be yesterday.
  it("reads tomorrow's times once the day has turned before the store has", () => {
    expect(phaseAt(at("2026-09-24T10:00"), DAYS)).toBe(PHASE.DAY);
  });

  it("does not know the phase past the days the store holds", () => {
    expect(phaseAt(at("2026-09-26T10:00"), DAYS)).toBeUndefined();
  });

  // That night began at an Isha the store does not hold.
  it("does not guess the night before the first stored Fajr", () => {
    expect(phaseAt(at("2026-09-23T17:00"), { tomorrow: DAYS.tomorrow })).toBeUndefined();
  });

  it("does not know the phase before any times are stored", () => {
    expect(phaseAt(at("2026-09-23T10:00"), {})).toBeUndefined();
  });
});

describe("nextPhaseStart", () => {
  it("is the next boundary across the stored days", () => {
    expect(nextPhaseStart(at("2026-09-23T12:00"), DAYS)).toEqual(at("2026-09-23T15:20"));
    expect(nextPhaseStart(at("2026-09-23T21:00"), DAYS)).toEqual(at("2026-09-24T04:31"));
  });

  // A boundary at or before now would wake the root at once, again and again.
  it("is never at or before now", () => {
    for (const instant of ["2026-09-24T10:00", "2026-09-24T23:00", "2026-09-26T10:00"]) {
      const next = nextPhaseStart(at(instant), DAYS);
      if (next) expect(next.getTime()).toBeGreaterThan(at(instant).getTime());
    }
  });

  it("is when the stored days run out, after the last boundary", () => {
    const next = nextPhaseStart(at("2026-09-24T23:00"), DAYS);

    expect(next).toBeDefined();
    expect(phaseAt(next!, DAYS)).toBeUndefined();
  });
});

describe("lightSpans", () => {
  const list = storedDayList(DAYS);

  it("runs from each Fajr to its Maghrib, across the stored days", () => {
    expect(lightSpans(list)).toEqual({
      from: at("2026-09-22T04:30").getTime(),
      until: at("2026-09-25T04:31").getTime(),
      light: [
        [at("2026-09-22T04:30").getTime(), at("2026-09-22T18:05").getTime()],
        [at("2026-09-23T04:30").getTime(), at("2026-09-23T18:05").getTime()],
        [at("2026-09-24T04:31").getTime(), at("2026-09-24T18:05").getTime()],
      ],
    });
  });

  // Native code resolves Adaptive from the spans alone; they match phaseAt.
  it("is light exactly where the phase is light", () => {
    const spans = lightSpans(list);
    if (!spans) throw new Error("no spans");
    for (let t = spans.from; t < spans.until; t += 7 * 60 * 1000) {
      const phase = phaseAt(new Date(t), DAYS);
      if (!phase) throw new Error(`no phase at ${t}`);
      const lit = spans.light.some(([start, end]) => t >= start && t < end);
      expect(lit).toBe(PHASE_BRIGHTNESS[phase] === BRIGHTNESS.LIGHT);
    }
  });

  it("is undefined before any times are stored", () => {
    expect(lightSpans([])).toBeUndefined();
  });
});

// The same table drives the iOS widget's rule: src/__tests__/ios-widget-swift-checks.test.ts.
describe("the shared phase table", () => {
  type FixtureDay = { date: string; fajr: string; sunrise: string; dhuhr: string } & Record<
    "asr" | "maghrib" | "isha",
    string
  >;
  type FixtureCase = {
    name: string;
    stored?: number[];
    at: string;
    phase: string | null;
    next: string | null;
  };
  const table = require("./fixtures/phaseCases.json") as {
    days: FixtureDay[];
    cases: FixtureCase[];
  };
  const toDay = (d: FixtureDay) =>
    day(d.date, {
      [PRAYER_ID.FAJR]: d.fajr,
      [OTHER_TIMING.SUNRISE]: d.sunrise,
      [PRAYER_ID.DHUHR]: d.dhuhr,
      [PRAYER_ID.ASR]: d.asr,
      [PRAYER_ID.MAGHRIB]: d.maghrib,
      [PRAYER_ID.ISHA]: d.isha,
    });
  // Stored days fill the slots in order, as the store holds them.
  const slots = (list: DayPrayerTimes[]): StoredDays =>
    list.length === 1
      ? { today: list[0] }
      : { yesterday: list[0], today: list[1], tomorrow: list[2] };

  it.each(table.cases.map((c) => [c.name, c] as const))("%s", (_, c) => {
    const days = slots((c.stored ?? table.days.map((_d, i) => i)).map((i) => toDay(table.days[i])));
    expect(phaseAt(at(c.at), days) ?? null).toBe(c.phase);
    expect(nextPhaseStart(at(c.at), days) ?? null).toEqual(c.next ? at(c.next) : null);
  });
});

describe("cardDayAt", () => {
  // The header's dates turn at midnight; the cards turn with them.
  it("shows the new date's day after midnight, before its Fajr", () => {
    expect(cardDayAt(at("2026-09-24T01:00"), DAYS)).toBe(DAYS.tomorrow);
  });

  it("keeps the day until midnight after its Isha", () => {
    expect(cardDayAt(at("2026-09-23T23:00"), DAYS)).toBe(DAYS.today);
  });

  // Far north in summer Isha can fall after midnight: its card must not be lost.
  it("keeps the night's day until Fajr when its Isha comes after midnight", () => {
    const lateIsha = {
      ...DAYS.today!,
      timings: { ...DAYS.today!.timings, [PRAYER_ID.ISHA]: "2026-09-24T00:40:00.000Z" },
    };
    const days = { ...DAYS, today: lateIsha };

    expect(cardDayAt(at("2026-09-24T00:50"), days)).toBe(lateIsha);
  });

  it("falls back to the night's day when today's date is not stored", () => {
    expect(cardDayAt(at("2026-09-24T01:00"), { today: DAYS.today })).toBe(DAYS.today);
  });
});

// Isha at 23:45 is counted up from for its window; the cards keep its night
// for as long, so the hero and the cards name the same Isha, then both turn.
describe("cardDayAt and the focus count after a late Isha", () => {
  const night = day("2026-09-23", { ...TIMES, [PRAYER_ID.ISHA]: "23:45" });
  const days: StoredDays = { today: night, tomorrow: DAYS.tomorrow };

  it.each([
    ["2026-09-23T23:59", true],
    ["2026-09-24T00:05", true],
    ["2026-09-24T00:14", true],
    ["2026-09-24T00:16", false],
  ])("at %s, Isha still counted up: %s", (instant, ishaHeld) => {
    const now = at(instant);
    const count = focusCount(now, days, { seconds: false }, false)!;
    const countsIsha = count.current && count.named.id === PRAYER_ID.ISHA;

    expect(countsIsha).toBe(ishaHeld);
    expect(cardDayAt(now, days)).toBe(ishaHeld ? night : DAYS.tomorrow);
  });
});
