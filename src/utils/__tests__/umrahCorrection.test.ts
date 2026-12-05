import { UMRAH_TOO_LONG_HOURS } from "@/constants/UmrahGuide";
import { UMRAH_FINISH, UMRAH_STAGE, UMRAH_TIME_EDGE } from "@/enums/umrah";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";
import {
  correctedVisits,
  correctionChanges,
  edgeBounds,
  isCorrectable,
} from "@/utils/umrahCorrection";

/** An instant in Makkah time (UTC+3), the page's scenario. */
const makkah = (day: number, time: string) => new Date(`2026-11-${day}T${time}:00+03:00`);

const visit = (rite: RiteVisit["rite"], enteredAt: Date, leftAt: Date): RiteVisit => ({
  rite,
  enteredAt: enteredAt.toISOString(),
  leftAt: leftAt.toISOString(),
});

// Tawaf 9:10-10:05 PM, Sa'i 10:40-11:52 PM, Tahallul 12:20-12:45 AM.
const SCENARIO: RiteVisit[] = [
  visit(UMRAH_STAGE.TAWAF, makkah(23, "21:10"), makkah(23, "22:05")),
  visit(UMRAH_STAGE.SAI, makkah(23, "22:40"), makkah(23, "23:52")),
  visit(UMRAH_STAGE.TAHALLUL, makkah(24, "00:20"), makkah(24, "00:45")),
];

/** A day after the Umrah: no bound comes from the clock. */
const LATER = makkah(25, "12:00");

const record = (over: Partial<UmrahRecord> = {}): UmrahRecord => ({
  id: "umrah-1",
  startedAt: SCENARIO[0].enteredAt,
  completedAt: SCENARIO[2].leftAt,
  durationMinutes: 215,
  hijriDate: "12 6 1448",
  gregorianDate: "2026-11-23",
  visits: SCENARIO,
  originalVisits: null,
  correctedAt: null,
  finishedBy: UMRAH_FINISH.COMPLETE,
  seen: false,
  resumed: false,
  ...over,
});

describe("correctedVisits", () => {
  it("moves a rite's first entry and last exit by the minutes given", () => {
    const moved = correctedVisits(SCENARIO, { [UMRAH_STAGE.TAWAF]: { start: -10, end: 5 } });
    expect(moved[0]).toEqual(visit(UMRAH_STAGE.TAWAF, makkah(23, "21:00"), makkah(23, "22:10")));
    expect(moved.slice(1)).toEqual(SCENARIO.slice(1));
  });

  it("moves only the outer edges of a rite visited twice", () => {
    const twice = [
      visit(UMRAH_STAGE.SAI, makkah(23, "22:40"), makkah(23, "23:00")),
      visit(UMRAH_STAGE.SAI, makkah(23, "23:10"), makkah(23, "23:52")),
    ];
    expect(correctedVisits(twice, { [UMRAH_STAGE.SAI]: { start: -5, end: 3 } })).toEqual([
      visit(UMRAH_STAGE.SAI, makkah(23, "22:35"), makkah(23, "23:00")),
      visit(UMRAH_STAGE.SAI, makkah(23, "23:10"), makkah(23, "23:55")),
    ]);
  });

  it("leaves the visits as they were with nothing moved", () => {
    expect(correctedVisits(SCENARIO, {})).toEqual(SCENARIO);
  });
});

describe("edgeBounds", () => {
  it("keeps Sa'i's start between Tawaf's end and its own end", () => {
    // Tawaf ended 10:05, Sa'i began 10:40 and ended 11:52.
    expect(edgeBounds(SCENARIO, {}, UMRAH_STAGE.SAI, UMRAH_TIME_EDGE.START, LATER)).toEqual({
      min: -35,
      max: 72,
    });
  });

  it("keeps Sa'i's end between its start and Tahallul's start", () => {
    expect(edgeBounds(SCENARIO, {}, UMRAH_STAGE.SAI, UMRAH_TIME_EDGE.END, LATER)).toEqual({
      min: -72,
      max: 28,
    });
  });

  it("measures against a neighbour's moved time", () => {
    // Tawaf's end moved 20 minutes later leaves Sa'i 15 minutes to move back.
    const edits = { [UMRAH_STAGE.TAWAF]: { start: 0, end: 20 } };
    expect(edgeBounds(SCENARIO, edits, UMRAH_STAGE.SAI, UMRAH_TIME_EDGE.START, LATER).min).toBe(
      -15
    );
  });

  it("measures a start against its own moved end", () => {
    const edits = { [UMRAH_STAGE.SAI]: { start: 0, end: -30 } };
    expect(edgeBounds(SCENARIO, edits, UMRAH_STAGE.SAI, UMRAH_TIME_EDGE.START, LATER).max).toBe(42);
  });

  it("lets Tawaf's start move back as far as its time limit", () => {
    const { min } = edgeBounds(SCENARIO, {}, UMRAH_STAGE.TAWAF, UMRAH_TIME_EDGE.START, LATER);
    expect(min).toBe(-UMRAH_TOO_LONG_HOURS[UMRAH_STAGE.TAWAF] * 60);
  });

  it("never sets Tahallul's end after now", () => {
    const now = makkah(24, "00:50");
    expect(edgeBounds(SCENARIO, {}, UMRAH_STAGE.TAHALLUL, UMRAH_TIME_EDGE.END, now).max).toBe(5);
  });

  it("lets Tahallul's end move on as far as its time limit", () => {
    const { max } = edgeBounds(SCENARIO, {}, UMRAH_STAGE.TAHALLUL, UMRAH_TIME_EDGE.END, LATER);
    expect(max).toBe(UMRAH_TOO_LONG_HOURS[UMRAH_STAGE.TAHALLUL] * 60);
  });

  it("keeps a time already past a neighbour inside its own bounds", () => {
    // Tawaf revisited after Sa'i began: its end already lies past Sa'i's start.
    const crossed = [
      visit(UMRAH_STAGE.TAWAF, makkah(23, "21:10"), makkah(23, "22:50")),
      ...SCENARIO.slice(1),
    ];
    const bounds = edgeBounds(crossed, {}, UMRAH_STAGE.TAWAF, UMRAH_TIME_EDGE.END, LATER);
    expect(bounds.min).toBeLessThanOrEqual(0);
    expect(bounds.max).toBeGreaterThanOrEqual(0);
  });
});

describe("correctionChanges", () => {
  it("names each time the correction moved, from and to", () => {
    const visits = correctedVisits(SCENARIO, {
      [UMRAH_STAGE.TAWAF]: { start: -10, end: 0 },
      [UMRAH_STAGE.SAI]: { start: 0, end: 3 },
    });
    const corrected = record({
      visits,
      originalVisits: SCENARIO,
      correctedAt: LATER.toISOString(),
    });
    expect(correctionChanges(corrected)).toEqual([
      {
        rite: UMRAH_STAGE.TAWAF,
        edge: UMRAH_TIME_EDGE.START,
        from: makkah(23, "21:10"),
        to: makkah(23, "21:00"),
      },
      {
        rite: UMRAH_STAGE.SAI,
        edge: UMRAH_TIME_EDGE.END,
        from: makkah(23, "23:52"),
        to: makkah(23, "23:55"),
      },
    ]);
  });

  it("has nothing to name for a record never corrected", () => {
    expect(correctionChanges(record())).toEqual([]);
  });
});

describe("isCorrectable", () => {
  it("allows one correction of a record with rite times", () => {
    expect(isCorrectable(record())).toBe(true);
    expect(isCorrectable(record({ correctedAt: LATER.toISOString() }))).toBe(false);
  });

  it("has nothing to correct in an old record or one with no rite timed", () => {
    expect(isCorrectable(record({ visits: null }))).toBe(false);
    expect(isCorrectable(record({ visits: [] }))).toBe(false);
  });
});
