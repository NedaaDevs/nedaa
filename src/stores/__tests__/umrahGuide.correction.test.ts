import { UMRAH_STAGE } from "@/enums/umrah";
import { UmrahDB } from "@/services/umrah-db";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { correctedVisits } from "@/utils/umrahCorrection";

jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    correctRecord: jest.fn(async () => true),
    getHistory: jest.fn(async () => []),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const db = jest.mocked(UmrahDB);
const store = () => useUmrahGuideStore.getState();

/** Moves the clock to a time in Makkah (UTC+3) in November 2026. */
const at = (day: number, time: string) =>
  jest.setSystemTime(new Date(`2026-11-${day}T${time}:00+03:00`));
const iso = (day: number, time: string) =>
  new Date(`2026-11-${day}T${time}:00+03:00`).toISOString();

const nextRite = () => {
  store().completeStage();
  store().moveToNextStage();
};

/** Tawaf 9:10-10:05 PM, Sa'i 10:40-11:52 PM, Tahallul 12:20-12:45 AM. */
const finishScenario = async () => {
  at(23, "20:00");
  store().startUmrah();
  nextRite();
  at(23, "21:10");
  const leaveTawaf = store().enterRite();
  at(23, "22:05");
  nextRite();
  leaveTawaf();
  at(23, "22:40");
  const leaveSai = store().enterRite();
  at(23, "23:52");
  nextRite();
  leaveSai();
  at(24, "00:20");
  store().enterRite();
  at(24, "00:45");
  store().completeStage();
  return store().completeUmrah();
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  useUmrahGuideStore.setState({ activeProgress: null, history: [], pendingRecords: [] });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("correctRecord", () => {
  it("writes the corrected times, keeping the first ones", async () => {
    const { record } = await finishScenario();
    at(24, "01:00");
    const visits = correctedVisits(record.visits ?? [], {
      [UMRAH_STAGE.TAWAF]: { start: -10, end: 0 },
    });

    await expect(store().correctRecord(record.id, visits)).resolves.toBe(true);

    const corrected = store().history[0];
    expect(corrected).toMatchObject({
      id: record.id,
      startedAt: iso(23, "21:00"),
      completedAt: iso(24, "00:45"),
      durationMinutes: 225,
      visits,
      originalVisits: record.visits,
      correctedAt: iso(24, "01:00"),
    });
    expect(db.correctRecord).toHaveBeenCalledWith(corrected);
  });

  it("dates the record again when its start moves to the day before", async () => {
    at(24, "00:10");
    store().startUmrah();
    nextRite();
    const leave = store().enterRite();
    at(24, "01:00");
    nextRite();
    leave();
    const { record } = await store().completeUmrah();
    expect(record.gregorianDate).toBe("2026-11-24");

    const visits = correctedVisits(record.visits ?? [], {
      [UMRAH_STAGE.TAWAF]: { start: -20, end: 0 },
    });
    await store().correctRecord(record.id, visits);
    expect(store().history[0].gregorianDate).toBe("2026-11-23");
  });

  it("corrects a record once", async () => {
    const { record } = await finishScenario();
    const visits = correctedVisits(record.visits ?? [], {
      [UMRAH_STAGE.SAI]: { start: 0, end: 3 },
    });
    await store().correctRecord(record.id, visits);
    const once = store().history[0];

    await expect(store().correctRecord(record.id, record.visits ?? [])).resolves.toBe(false);
    expect(store().history[0]).toEqual(once);
    expect(db.correctRecord).toHaveBeenCalledTimes(1);
  });

  it("keeps the record as it was when the write fails", async () => {
    const { record } = await finishScenario();
    db.correctRecord.mockRejectedValueOnce(new Error("disk full"));
    const visits = correctedVisits(record.visits ?? [], {
      [UMRAH_STAGE.SAI]: { start: 0, end: 3 },
    });

    await expect(store().correctRecord(record.id, visits)).resolves.toBe(false);
    expect(store().history[0]).toEqual(record);
  });

  it("leaves a record still waiting to be saved as it is", async () => {
    db.saveRecord.mockRejectedValueOnce(new Error("disk full"));
    const { record, saved } = await finishScenario();
    expect(saved).toBe(false);
    const visits = correctedVisits(record.visits ?? [], {
      [UMRAH_STAGE.SAI]: { start: 0, end: 3 },
    });

    await expect(store().correctRecord(record.id, visits)).resolves.toBe(false);

    expect(store().history[0]).toEqual(record);
    expect(store().pendingRecords).toEqual([record]);
    expect(db.correctRecord).not.toHaveBeenCalled();
  });

  it("keeps the one correction when the times given are the saved ones", async () => {
    const { record } = await finishScenario();

    await expect(store().correctRecord(record.id, record.visits ?? [])).resolves.toBe(false);

    expect(store().history[0]).toEqual(record);
    expect(db.correctRecord).not.toHaveBeenCalled();
  });

  it("keeps the record as it was when its row already holds a correction", async () => {
    const { record } = await finishScenario();
    db.correctRecord.mockResolvedValueOnce(false);
    const visits = correctedVisits(record.visits ?? [], {
      [UMRAH_STAGE.SAI]: { start: 0, end: 3 },
    });

    await expect(store().correctRecord(record.id, visits)).resolves.toBe(false);
    expect(store().history[0]).toEqual(record);
  });

  it("has nothing to correct in a record it does not hold", async () => {
    await expect(store().correctRecord("missing", [])).resolves.toBe(false);
    expect(db.correctRecord).not.toHaveBeenCalled();
  });
});
