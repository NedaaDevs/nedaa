import { UMRAH_FINISH, UMRAH_STAGE, UMRAH_TABLE_ROW } from "@/enums/umrah";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";
import { correctUmrahRecord } from "@/utils/umrahRecord";
import { recordTable } from "@/utils/umrahTable";

// hijri-native is a native module; a corrected record only needs some day.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: { fromTimestamp: () => ({ year: 1448, month: 6, day: 12 }) },
}));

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

describe("recordTable", () => {
  it("lists each rite with its range and the rest between, then the total", () => {
    const table = recordTable(record());
    expect(table?.rows).toEqual([
      expect.objectContaining({ kind: UMRAH_TABLE_ROW.RITE, rite: UMRAH_STAGE.TAWAF }),
      {
        kind: UMRAH_TABLE_ROW.REST,
        after: UMRAH_STAGE.TAWAF,
        before: UMRAH_STAGE.SAI,
        minutes: 35,
      },
      expect.objectContaining({ kind: UMRAH_TABLE_ROW.RITE, rite: UMRAH_STAGE.SAI }),
      {
        kind: UMRAH_TABLE_ROW.REST,
        after: UMRAH_STAGE.SAI,
        before: UMRAH_STAGE.TAHALLUL,
        minutes: 28,
      },
      expect.objectContaining({ kind: UMRAH_TABLE_ROW.RITE, rite: UMRAH_STAGE.TAHALLUL }),
    ]);
    const sai = table?.rows[2];
    expect(sai?.kind === UMRAH_TABLE_ROW.RITE && sai.time).toMatchObject({
      minutes: 72,
      ranged: true,
      start: makkah(23, "22:40"),
      end: makkah(23, "23:52"),
    });
    expect(table?.total).toEqual({
      minutes: 215,
      span: { start: makkah(23, "21:10"), end: makkah(24, "00:45"), minutes: 215 },
    });
  });

  it("adds every row up to the total", () => {
    const table = recordTable(record());
    const sum = table?.rows.reduce(
      (total, row) => total + (row.kind === UMRAH_TABLE_ROW.REST ? row.minutes : row.time.minutes),
      0
    );
    expect(sum).toBe(table?.total.minutes);
  });

  it("has no table for an old record saved with a total alone", () => {
    expect(recordTable(record({ visits: null }))).toBeNull();
  });

  it("has no table when a rite starts before the one before it ended", () => {
    // Sa'i entered at 9:50 PM, 15 minutes before Tawaf's end: the lines would add up to 230, not 215.
    const visits = [
      SCENARIO[0],
      visit(UMRAH_STAGE.SAI, makkah(23, "21:50"), makkah(23, "23:52")),
      SCENARIO[2],
    ];
    expect(recordTable(record({ visits }))).toBeNull();
  });

  it("leaves out a rite never reached, and the rest before it", () => {
    const table = recordTable(record({ visits: SCENARIO.slice(0, 2) }));
    expect(table?.rows.map((row) => row.kind)).toEqual([
      UMRAH_TABLE_ROW.RITE,
      UMRAH_TABLE_ROW.REST,
      UMRAH_TABLE_ROW.RITE,
    ]);
  });

  it("gives a resumed Umrah its visits added up, with no ranges and no rests", () => {
    // Sa'i resumed four days later: a rest or a range would hold the days away.
    const resumed = [
      SCENARIO[0],
      visit(UMRAH_STAGE.SAI, makkah(23, "22:40"), makkah(23, "23:00")),
      visit(UMRAH_STAGE.SAI, makkah(27, "20:00"), makkah(27, "20:52")),
      visit(UMRAH_STAGE.TAHALLUL, makkah(27, "21:20"), makkah(27, "21:45")),
    ];
    const table = recordTable(record({ visits: resumed, resumed: true }));
    expect(table?.rows.map((row) => row.kind)).toEqual([
      UMRAH_TABLE_ROW.RITE,
      UMRAH_TABLE_ROW.RITE,
      UMRAH_TABLE_ROW.RITE,
    ]);
    const sai = table?.rows[1];
    expect(sai?.kind === UMRAH_TABLE_ROW.RITE && sai.time).toMatchObject({
      minutes: 72,
      ranged: false,
    });
    expect(table?.total).toEqual({ minutes: 55 + 72 + 25, span: null });
  });

  it("marks only the rite whose time the correction moved", () => {
    const corrected = [
      visit(UMRAH_STAGE.TAWAF, makkah(23, "21:00"), makkah(23, "22:05")),
      ...SCENARIO.slice(1),
    ];
    const saved = correctUmrahRecord(
      record({ visits: SCENARIO }),
      corrected,
      new Date("2026-11-24T00:00:00Z")
    );
    const table = recordTable(saved);
    const marks = table?.rows.flatMap((row) =>
      row.kind === UMRAH_TABLE_ROW.RITE ? [[row.rite, row.corrected]] : []
    );
    expect(marks).toEqual([
      [UMRAH_STAGE.TAWAF, true],
      [UMRAH_STAGE.SAI, false],
      [UMRAH_STAGE.TAHALLUL, false],
    ]);
    expect(table?.total.minutes).toBe(225);
    expect(table?.total.minutes).toBe(saved.durationMinutes);
  });
});
