// In-memory expo-file-system so the atomic write can be observed call by call.
const mockFs = { files: new Map<string, string>(), ops: [] as string[] };

jest.mock("expo-file-system", () => {
  class Directory {
    uri: string;
    constructor(base: string, name: string) {
      this.uri = `${base}/${name}`;
    }
    get exists() {
      return true;
    }
    create() {
      mockFs.ops.push(`mkdir ${this.uri}`);
    }
  }
  class File {
    uri: string;
    constructor(dir: Directory, name: string) {
      this.uri = `${dir.uri}/${name}`;
    }
    get exists() {
      return mockFs.files.has(this.uri);
    }
    create() {
      mockFs.files.set(this.uri, "");
      mockFs.ops.push(`create ${this.uri}`);
    }
    writeSync(contents: string) {
      mockFs.files.set(this.uri, contents);
      mockFs.ops.push(`write ${this.uri}`);
    }
    delete() {
      mockFs.files.delete(this.uri);
      mockFs.ops.push(`delete ${this.uri}`);
    }
    async move(dest: File, options?: { overwrite?: boolean }) {
      if (mockFs.files.has(dest.uri) && !options?.overwrite) throw new Error("exists");
      const contents = mockFs.files.get(this.uri) ?? "";
      mockFs.files.delete(this.uri);
      mockFs.files.set(dest.uri, contents);
      mockFs.ops.push(`move ${this.uri} -> ${dest.uri}`);
    }
  }
  return { File, Directory, Paths: { document: "/doc" } };
});

// eslint-disable-next-line import/first -- imports must follow jest.mock hoisting
import {
  WIDGET_SNAPSHOT_VERSION,
  buildWidgetSnapshot,
  todayUtcBounds,
  writeSnapshotFile,
} from "@/services/widgetSnapshotFile";
// eslint-disable-next-line import/first
import { QADA_ENTRY_STATUS, QADA_ENTRY_TYPE } from "@/constants/Qada";
// eslint-disable-next-line import/first
import type { QadaWidgetRow } from "@/services/qada-db";
// eslint-disable-next-line import/first
import type { WidgetSnapshotInputs } from "@/services/widgetSnapshotFile";
// eslint-disable-next-line import/first
import type { DayPrayerTimes } from "@/types/prayerTimes";
// eslint-disable-next-line import/first
import fixture from "@/utils/__tests__/fixtures/athkar-widget-periods.json";

const day = (date: number) => ({
  date,
  timezone: "Asia/Riyadh",
  timings: { fajr: "f", dhuhr: "d", asr: "a", maghrib: "m", isha: "i" },
  otherTimings: {
    sunrise: "s",
    sunset: "",
    imsak: "",
    midnight: "",
    firstthird: "",
    lastthird: "",
  },
});

// 2026-09-06T01:00Z is 04:00 in Riyadh (UTC+3), so "today" there is the 6th.
const makeInputs = (overrides: Partial<WidgetSnapshotInputs> = {}): WidgetSnapshotInputs => ({
  nowMs: Date.parse("2026-09-06T01:00:00Z"),
  timezone: "Asia/Riyadh",
  hijriDaysOffset: 0,
  useWesternNumerals: false,
  language: "ar",
  prayerDays: [day(20260905), day(20260906), day(20260907), day(20260908), day(20260909)],
  hijriLabel: "١٤ ربيع الأول ١٤٤٨",
  hijriDate: { day: 14, month: 3, year: 1448 },
  importantDays: [{ id: "eid", name: "Eid", hijriLabel: "x", dateISO: "2026-09-20" }],
  athkar: {
    morning: { completed: 22, total: 22, completedAt: "2026-09-06T04:10:00.000Z" },
    evening: { completed: 0, total: 22, completedAt: null },
    streak: { current: 5, longest: 12 },
  },
  qadaTotals: { totalMissed: 30, totalCompleted: 12 },
  qadaCompletedToday: 1,
  ...overrides,
});

describe("buildWidgetSnapshot athkar period", () => {
  const stored = fixture.scenarios[0];
  const inputsAt = (iso: string) =>
    makeInputs({ nowMs: Date.parse(iso), prayerDays: stored.days as unknown as DayPrayerTimes[] });

  test("writes the spans the app's rule builds over every stored day", () => {
    expect(buildWidgetSnapshot(inputsAt("2026-12-10T23:00:00+03:00")).athkar.periods).toEqual(
      stored.spans
    );
  });

  test("credits the day of the period at the write, not the calendar day", () => {
    const night = buildWidgetSnapshot(inputsAt("2026-12-10T00:30:00+03:00")).athkar;
    expect(night).toMatchObject({ date: 20261210, creditedDay: 20261209 });
    const evening = buildWidgetSnapshot(inputsAt("2026-12-10T23:00:00+03:00")).athkar;
    expect(evening).toMatchObject({ date: 20261210, creditedDay: 20261210 });
  });

  test("with no stored times, writes no spans and credits the calendar day", () => {
    const s = buildWidgetSnapshot(makeInputs({ prayerDays: [] }));
    expect(s.athkar).toMatchObject({ periods: [], creditedDay: 20260906 });
  });
});

describe("buildWidgetSnapshot", () => {
  test("carries yesterday, today and the next two days, in the snapshot timezone", () => {
    const s = buildWidgetSnapshot(makeInputs());
    expect(s.version).toBe(WIDGET_SNAPSHOT_VERSION);
    expect(s.prayerTimes.days.map((d) => d.date)).toEqual([20260905, 20260906, 20260907, 20260908]);
    expect(s.prayerTimes.timezone).toBe("Asia/Riyadh");
  });

  test("after midnight yesterday still comes from the database", () => {
    // 00:05 in Riyadh on the 7th: yesterday is the 6th, whose Isha may still be counting up.
    const s = buildWidgetSnapshot(makeInputs({ nowMs: Date.parse("2026-09-06T21:05:00Z") }));
    expect(s.prayerTimes.days.map((d) => d.date)).toEqual([20260906, 20260907, 20260908, 20260909]);
  });

  test("leaves yesterday out when the database lacks it", () => {
    const s = buildWidgetSnapshot(makeInputs({ prayerDays: [day(20260906), day(20260907)] }));
    expect(s.prayerTimes.days.map((d) => d.date)).toEqual([20260906, 20260907]);
  });

  test("drops a missing day rather than inventing one", () => {
    const s = buildWidgetSnapshot(makeInputs({ prayerDays: [day(20260906), day(20260908)] }));
    expect(s.prayerTimes.days.map((d) => d.date)).toEqual([20260906, 20260908]);
  });

  test("stamps every today-keyed group with the same date", () => {
    const s = buildWidgetSnapshot(makeInputs());
    expect(s.hijriToday).toEqual({
      date: 20260906,
      hijriLabel: "١٤ ربيع الأول ١٤٤٨",
      day: 14,
      month: 3,
      year: 1448,
    });
    expect(s.athkar.date).toBe(20260906);
    expect(s.qada.date).toBe(20260906);
  });

  test("today follows the timezone, not UTC", () => {
    // 22:30Z on the 5th is 01:30 on the 6th in Riyadh.
    const s = buildWidgetSnapshot(makeInputs({ nowMs: Date.parse("2026-09-05T22:30:00Z") }));
    expect(s.athkar.date).toBe(20260906);
  });

  test("copies config, athkar and qada through unchanged", () => {
    const s = buildWidgetSnapshot(makeInputs());
    expect(s.config).toEqual({
      useWesternNumerals: false,
      timezone: "Asia/Riyadh",
      hijriDaysOffset: 0,
      language: "ar",
    });
    expect(s.athkar.streak).toEqual({ current: 5, longest: 12 });
    expect(s.qada).toEqual({
      date: 20260906,
      totalMissed: 30,
      totalCompleted: 12,
      completedToday: 1,
      ledger: null,
      widgetOpsApplied: 0,
    });
  });

  test("carries the Qada tables the widget records against, and its newest tap written", () => {
    const tables = {
      totals: { missed: 2, completed: 1, updatedAt: "s" },
      rows: [
        [4, 2, QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.PENDING, "c", "s"] satisfies QadaWidgetRow,
      ],
      lastId: 4,
    };
    const s = buildWidgetSnapshot(makeInputs({ qadaLedger: { ...tables, applied: 9 } }));
    expect(s.qada).toMatchObject({ ledger: tables, widgetOpsApplied: 9 });
  });

  test("carries the city the widgets name in their footer", () => {
    expect(buildWidgetSnapshot(makeInputs({ city: "Riyadh" })).city).toBe("Riyadh");
  });

  test("carries the app's Ramadan window for the Ramadan widget", () => {
    const ramadan = { ramadanStartISO: "2027-02-08", ramadanLength: 29 };
    expect(buildWidgetSnapshot(makeInputs({ ramadan })).ramadan).toEqual(ramadan);
  });

  test("no Ramadan window is null, never a missing field", () => {
    expect(buildWidgetSnapshot(makeInputs()).ramadan).toBeNull();
  });

  test("an unknown city is an empty name, never a missing field", () => {
    expect(buildWidgetSnapshot(makeInputs()).city).toBe("");
  });
});

describe("todayUtcBounds", () => {
  test("brackets the local day in UTC", () => {
    expect(todayUtcBounds(Date.parse("2026-09-06T01:00:00Z"), "Asia/Riyadh")).toEqual({
      startIso: "2026-09-05T21:00:00.000Z",
      endIso: "2026-09-06T21:00:00.000Z",
    });
  });
});

describe("writeSnapshotFile", () => {
  beforeEach(() => {
    mockFs.files.clear();
    mockFs.ops.length = 0;
  });

  test("writes the whole document to a temp file, then renames it into place", async () => {
    const s = buildWidgetSnapshot(makeInputs());
    await writeSnapshotFile(s);

    expect(mockFs.ops).toEqual([
      "create /doc/widgets/snapshot.json.tmp",
      "write /doc/widgets/snapshot.json.tmp",
      "move /doc/widgets/snapshot.json.tmp -> /doc/widgets/snapshot.json",
    ]);
    expect(JSON.parse(mockFs.files.get("/doc/widgets/snapshot.json") ?? "")).toEqual(s);
    expect(mockFs.files.has("/doc/widgets/snapshot.json.tmp")).toBe(false);
  });

  test("replaces an existing snapshot and a stale temp file", async () => {
    mockFs.files.set("/doc/widgets/snapshot.json", "old");
    mockFs.files.set("/doc/widgets/snapshot.json.tmp", "torn");
    await writeSnapshotFile(buildWidgetSnapshot(makeInputs()));

    expect(mockFs.ops[0]).toBe("delete /doc/widgets/snapshot.json.tmp");
    expect(mockFs.ops).not.toContain("delete /doc/widgets/snapshot.json");
    expect(mockFs.files.get("/doc/widgets/snapshot.json")).not.toBe("old");
  });
});
