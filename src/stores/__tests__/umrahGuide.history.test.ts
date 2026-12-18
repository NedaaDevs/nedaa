import { LOG_EVENT } from "@/constants/LogEvents";
import { AppLogger } from "@/utils/appLogger";
import { UMRAH_FINISH } from "@/enums/umrah";
import { UmrahDB } from "@/services/umrah-db";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { UmrahRecord } from "@/types/umrah";

jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    correctRecord: jest.fn(async () => true),
    markSeen: jest.fn(async () => {}),
    getHistory: jest.fn(async () => []),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { event: jest.fn(), create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const db = jest.mocked(UmrahDB);
const store = () => useUmrahGuideStore.getState();

const record = (id: string, over: Partial<UmrahRecord> = {}): UmrahRecord => ({
  id,
  startedAt: "2026-11-23T18:10:00.000Z",
  completedAt: "2026-11-23T21:45:00.000Z",
  durationMinutes: 215,
  hijriDate: "3 6 1448",
  gregorianDate: "2026-11-23",
  visits: null,
  originalVisits: null,
  correctedAt: null,
  finishedBy: UMRAH_FINISH.COMPLETE,
  seen: false,
  resumed: false,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  useUmrahGuideStore.setState({ history: [], pendingRecords: [], historyFailed: false });
});

/** A promise the test settles, to hold a write or a read in flight. */
const held = <T>() => {
  let settle!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (settle = resolve));
  return { promise, settle };
};

describe("reading past Umrahs", () => {
  it("lists the newest first, whatever order the read gives", async () => {
    db.getHistory.mockResolvedValueOnce([
      record("older", { completedAt: "2026-11-20T21:45:00.000Z" }),
      record("newest", { completedAt: "2026-11-30T21:45:00.000Z" }),
      record("middle", { completedAt: "2026-11-25T21:45:00.000Z" }),
    ]);
    await store().loadHistory();
    expect(store().history.map((each) => each.id)).toEqual(["newest", "middle", "older"]);
  });

  it("reads once while a read is under way", async () => {
    const read = held<UmrahRecord[]>();
    db.getHistory.mockReturnValueOnce(read.promise);
    const first = store().loadHistory();
    const second = store().loadHistory();
    read.settle([record("a")]);
    await Promise.all([first, second]);
    expect(db.getHistory).toHaveBeenCalledTimes(1);
  });

  it("keeps a record opened while the read was under way", async () => {
    useUmrahGuideStore.setState({ history: [record("a")] });
    const read = held<UmrahRecord[]>();
    db.getHistory.mockReturnValueOnce(read.promise);
    const loading = store().loadHistory();
    await store().markRecordSeen("a");
    read.settle([record("a")]);
    await loading;
    expect(store().history[0]?.seen).toBe(true);
  });

  it("keeps a correction made while the read was under way", async () => {
    const corrected = record("a", { correctedAt: "2026-11-24T08:00:00.000Z" });
    useUmrahGuideStore.setState({ history: [corrected] });
    const read = held<UmrahRecord[]>();
    db.getHistory.mockReturnValueOnce(read.promise);
    const loading = store().loadHistory();
    read.settle([record("a")]);
    await loading;
    expect(store().history[0]?.correctedAt).toBe("2026-11-24T08:00:00.000Z");
  });

  it("says the list could not be read, and clears that once a read lands", async () => {
    db.getHistory.mockRejectedValueOnce(new Error("locked"));
    await store().loadHistory();
    expect(store().historyFailed).toBe(true);

    db.getHistory.mockResolvedValueOnce([record("a")]);
    await store().loadHistory();
    expect(store().historyFailed).toBe(false);
    expect(store().history.map((each) => each.id)).toEqual(["a"]);
  });

  it("keeps the records it had when a read fails", async () => {
    useUmrahGuideStore.setState({ history: [record("kept")] });
    db.getHistory.mockRejectedValueOnce(new Error("locked"));
    await store().loadHistory();
    expect(store().history.map((each) => each.id)).toEqual(["kept"]);
  });
});

describe("opening a record", () => {
  it("marks it seen in the list and on disk", async () => {
    useUmrahGuideStore.setState({ history: [record("new"), record("other")] });
    await store().markRecordSeen("new");
    expect(store().history.map((each) => each.seen)).toEqual([true, false]);
    expect(db.markSeen).toHaveBeenCalledWith("new");
  });

  it("writes nothing for a record already seen", async () => {
    useUmrahGuideStore.setState({ history: [record("old", { seen: true })] });
    await store().markRecordSeen("old");
    expect(db.markSeen).not.toHaveBeenCalled();
  });

  it("saves a waiting record as seen, with no write of its own", async () => {
    const waiting = record("waiting");
    useUmrahGuideStore.setState({ history: [waiting], pendingRecords: [waiting] });
    await store().markRecordSeen("waiting");
    expect(store().pendingRecords[0]?.seen).toBe(true);
    expect(db.markSeen).not.toHaveBeenCalled();
  });

  it("writes a record opened while its save was under way as seen", async () => {
    const waiting = record("waiting");
    useUmrahGuideStore.setState({ history: [waiting], pendingRecords: [waiting] });
    const write = held<void>();
    db.saveRecord.mockReturnValueOnce(write.promise);
    const saving = store().savePendingRecords();
    await store().markRecordSeen("waiting");
    write.settle();
    await saving;
    expect(db.markSeen).toHaveBeenCalledWith("waiting");
    expect(store().pendingRecords).toEqual([]);
  });

  it("saves the opened copy of a record that waited", async () => {
    const waiting = record("waiting");
    useUmrahGuideStore.setState({ history: [waiting], pendingRecords: [waiting] });
    await store().markRecordSeen("waiting");
    await store().savePendingRecords();
    expect(db.saveRecord).toHaveBeenCalledWith(expect.objectContaining({ seen: true }));
  });

  it("keeps it seen for now when the write fails", async () => {
    useUmrahGuideStore.setState({ history: [record("new")] });
    const failure = new Error("locked");
    const event = jest.mocked(AppLogger.event);
    event.mockImplementationOnce(() => {
      throw new Error("logger unavailable");
    });
    db.markSeen.mockRejectedValueOnce(failure);
    await store().markRecordSeen("new");
    expect(store().history[0]?.seen).toBe(true);
    expect(event).toHaveBeenCalledWith(LOG_EVENT.UMRAH_MARK_SEEN_FAILED, { count: 1 }, failure);
  });
});
