import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ScheduledAlarmType } from "@/enums/alarm";
import { useAlarmStore } from "@/stores/alarm";
import { REPO_ROOT } from "@/test-helpers/routeTree";
import { blockOf } from "@/test-helpers/sourceBlock";

// The iOS alarm database on Node's SQLite. Its pending-challenge read is the
// query AlarmDatabase.swift runs; the rest is the minimum the store calls.
const swift = readFileSync(join(REPO_ROOT, "modules/expo-alarm/ios/AlarmDatabase.swift"), "utf8");
const swiftLiteral = (name: string): string => {
  const found = new RegExp(`static let ${name} = """\\n([\\s\\S]*?)\\n\\s*"""`).exec(swift);
  if (!found) throw new Error(`${name} not found in AlarmDatabase.swift`);
  return found[1];
};
const OPEN_PENDING_SQL = swiftLiteral("openPendingChallengeSql");
const DELETE_STALE_SQL = swiftLiteral("deleteStaleChallengeSql").replace(
  "\\(openPendingChallengeSql)",
  OPEN_PENDING_SQL
);
const DELETE_ALL_SQL = swiftLiteral("deleteAllAlarmsSql");
const COMPLETE_PENDING_SQL = swiftLiteral("completePendingAlarmSql");
const DELETE_PENDING_SQL = swiftLiteral("deletePendingChallengeSql");

type MockRow = Record<string, unknown>;
type MockDb = {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    run: (...p: unknown[]) => unknown;
    get: (...p: unknown[]) => MockRow | undefined;
  };
};
const mockState: {
  db: MockDb | null;
  clearFails: boolean;
  cancelRejects: boolean;
  calls: string[];
  afterMark: (() => void) | null;
} = {
  db: null,
  clearFails: false,
  cancelRejects: false,
  calls: [],
  afterMark: null,
};

const mockDb = (): MockDb => {
  if (!mockState.db) throw new Error("no database: beforeEach opens one");
  return mockState.db;
};

const mockText = (row: MockRow, column: string): string => {
  const value = row[column];
  if (typeof value !== "string") throw new Error(`${column} is not text`);
  return value;
};

const mockNumber = (row: MockRow, column: string): number => {
  const value = row[column];
  if (typeof value !== "number") throw new Error(`${column} is not a number`);
  return value;
};

const mockPending = () => {
  const row = mockDb().prepare(OPEN_PENDING_SQL).get();
  if (!row) return null;
  return {
    alarmId: mockText(row, "alarm_id"),
    alarmType: mockText(row, "alarm_type"),
    title: mockText(row, "title"),
    timestamp: mockNumber(row, "timestamp") * 1000,
  };
};

const mockNative: Record<string, (...args: unknown[]) => unknown> = {
  getPendingChallenge: async () => mockPending(),
  markAlarmCompleted: (id) => {
    mockDb().prepare("UPDATE alarms SET completed = 1 WHERE id = ?").run(id);
    mockState.afterMark?.();
    return true;
  },
  cancelAlarm: async () => {
    mockState.calls.push("cancelAlarm");
    if (mockState.cancelRejects) throw new Error("cancel failed");
    return true;
  },
  deleteAlarmFromDB: (id) => {
    if (typeof id !== "string") throw new Error("deleteAlarmFromDB: id is not a string");
    mockDeleteAlarm(id);
    return true;
  },
  // Native cancelAll: its delete of every row, then its clear.
  cancelAllAlarms: async () => {
    mockDb().exec(`BEGIN IMMEDIATE; ${DELETE_ALL_SQL}; COMMIT`);
    await mockNative.clearPendingChallenge();
    return true;
  },
  // A failed clear writes nothing: lock wait timed out, or no background time.
  clearPendingChallenge: async (ownerId) => {
    mockState.calls.push("clearPendingChallenge");
    if (mockState.clearFails) return false;
    const owner = ownerId ?? null;
    mockDb().exec("BEGIN IMMEDIATE");
    mockDb().prepare(COMPLETE_PENDING_SQL).run(owner);
    mockDb().prepare(DELETE_PENDING_SQL).run(owner);
    mockDb().exec("COMMIT");
    return true;
  },
};

jest.mock(
  "expo-alarm",
  () =>
    new Proxy(
      {},
      {
        get: (_target, name: string) => {
          if (name === "__esModule") return true;
          // Looked up per call: the store reads this module before the fakes exist.
          return (...args: unknown[]) => {
            if (name in mockNative) return mockNative[name](...args);
            mockState.calls.push(name);
            return Promise.resolve(true);
          };
        },
      }
    )
);
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("@/localization/i18n", () => ({
  __esModule: true,
  default: { t: (k: string) => k, changeLanguage: jest.fn() },
}));
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));
jest.mock("@/stores/alarmSettings", () => ({
  useAlarmSettingsStore: { getState: () => ({ fajr: { snooze: { maxCount: 3 } } }) },
}));

const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";
const EFFECTS = ["stopAllAlarmEffects", "cancelAllBackups", "endAllLiveActivities"];

const arm = async (id: string) => {
  mockDb()
    .prepare(
      "INSERT INTO alarms (id, alarm_type, title, trigger_time, completed) VALUES (?, ?, ?, ?, 0)"
    )
    .run(id, ScheduledAlarmType.FAJR, "Fajr", Date.now());
  await useAlarmStore.getState().scheduleAlarm({
    id,
    triggerDate: new Date(Date.now() - 60_000),
    title: "Fajr",
    alarmType: ScheduledAlarmType.FAJR,
  });
};

// Both native ring sites record a challenge only when none is open.
const ring = (id: string) => {
  if (mockPending()) return;
  mockDb()
    .prepare("INSERT OR REPLACE INTO pending_challenge VALUES (1, ?, ?, 'Fajr', ?)")
    .run(id, ScheduledAlarmType.FAJR, Date.now() / 1000);
};

// Native deleteAlarm: one transaction, the stale challenge first.
const mockDeleteAlarm = (id: string) => {
  mockDb().exec("BEGIN IMMEDIATE");
  mockDb().prepare(DELETE_STALE_SQL).run(id);
  mockDb().prepare("DELETE FROM alarms WHERE id = ?").run(id);
  mockDb().exec("COMMIT");
};

// The observer's sweep of an alarm row older than 2 h, completed or not.
const sweep = mockDeleteAlarm;

const pendingId = () => {
  const row = mockDb().prepare("SELECT alarm_id FROM pending_challenge").get();
  return row ? mockText(row, "alarm_id") : null;
};

beforeEach(() => {
  const { DatabaseSync } = jest.requireActual<{ DatabaseSync: new (path: string) => MockDb }>(
    "node:sqlite"
  );
  mockState.db = new DatabaseSync(":memory:");
  mockState.db.exec(`
    CREATE TABLE alarms (id TEXT PRIMARY KEY, alarm_type TEXT NOT NULL, title TEXT NOT NULL,
      trigger_time REAL NOT NULL, completed INTEGER DEFAULT 0, is_backup INTEGER DEFAULT 0,
      created_at REAL NOT NULL DEFAULT 0);
    CREATE TABLE pending_challenge (id INTEGER PRIMARY KEY CHECK (id = 1),
      alarm_id TEXT NOT NULL, alarm_type TEXT NOT NULL, title TEXT NOT NULL,
      timestamp REAL NOT NULL);
  `);
  mockState.clearFails = false;
  mockState.cancelRejects = false;
  mockState.calls = [];
  mockState.afterMark = null;
  useAlarmStore.setState({ scheduledAlarms: {} });
});

describe("a pending challenge left by a completed alarm", () => {
  it("is deleted with its alarm row by the observer's sweep", () => {
    const observer = readFileSync(
      join(REPO_ROOT, "modules/expo-alarm/ios/AlarmObserver.swift"),
      "utf8"
    );
    expect(blockOf(observer, "func detectMissedDismissals(")).toContain(".deleteAlarm(id:");
    const deleteAlarm = blockOf(swift, "func deleteAlarm(");
    expect(deleteAlarm).toContain("inTransaction(");
    // With the row gone first, the challenge reads open and the stale delete
    // keeps it.
    const staleFirst = deleteAlarm.indexOf("step(db, Self.deleteStaleChallengeSql, id)");
    const rowAfter = deleteAlarm.indexOf('step(db, "DELETE FROM alarms WHERE id = ?", id)');
    expect(staleFirst).toBeGreaterThanOrEqual(0);
    expect(rowAfter).toBeGreaterThan(staleFirst);
  });

  it("is deleted with its alarm row by the store's cancels", () => {
    const module = readFileSync(
      join(REPO_ROOT, "modules/expo-alarm/ios/ExpoAlarmModule.swift"),
      "utf8"
    );
    expect(blockOf(module, 'Function("deleteAlarmFromDB")')).toContain(".deleteAlarm(id:");
    const deleteAll = blockOf(swift, "func deleteAllAlarms(");
    expect(deleteAll).toContain("inTransaction(");
    expect(deleteAll).toContain("deleteAllAlarmsSql");
  });

  it("is the query getPendingChallenge runs", () => {
    expect(OPEN_PENDING_SQL).toBeDefined();
    expect(swift).toMatch(
      /func getPendingChallenge\(\)[^{]*\{\s*querySingle\(\s*Self\.openPendingChallengeSql/
    );
  });

  it("does not stop the next alarm's clean-up", async () => {
    await arm(FIRST);
    ring(FIRST);
    mockState.clearFails = true;
    await useAlarmStore.getState().completeAlarm(FIRST);
    expect(pendingId()).toBe(FIRST);

    mockState.clearFails = false;
    await arm(SECOND);
    ring(SECOND);
    mockState.calls = [];
    await useAlarmStore.getState().completeAlarm(SECOND);

    expect(mockState.calls).toEqual(expect.arrayContaining(EFFECTS));
    expect(pendingId()).toBeNull();
  });

  it("does not stop the next alarm's clean-up after the sweep", async () => {
    await arm(FIRST);
    ring(FIRST);
    mockState.clearFails = true;
    await useAlarmStore.getState().completeAlarm(FIRST);

    mockState.clearFails = false;
    sweep(FIRST);
    await arm(SECOND);
    ring(SECOND);
    mockState.calls = [];
    await useAlarmStore.getState().completeAlarm(SECOND);

    expect(mockState.calls).toEqual(expect.arrayContaining(EFFECTS));
    expect(pendingId()).toBeNull();
  });

  it("does not stop the clean-up when the next ring recorded nothing", async () => {
    await arm(FIRST);
    ring(FIRST);
    mockState.clearFails = true;
    await useAlarmStore.getState().completeAlarm(FIRST);

    mockState.clearFails = false;
    await arm(SECOND);
    mockState.calls = [];
    await useAlarmStore.getState().completeAlarm(SECOND);

    expect(mockState.calls).toEqual(expect.arrayContaining(EFFECTS));
  });
});

describe("a pending challenge left behind on the cancel paths", () => {
  // A completion whose clear fails and whose native cancel rejects still
  // drops the alarm; its challenge row stays behind.
  it("does not block after a later cancel deletes its completed alarm", async () => {
    await arm(FIRST);
    ring(FIRST);
    mockState.clearFails = true;
    mockState.cancelRejects = true;
    await useAlarmStore.getState().completeAlarm(FIRST);
    expect(useAlarmStore.getState().scheduledAlarms[FIRST]).toBeUndefined();
    expect(pendingId()).toBe(FIRST);

    mockState.clearFails = false;
    mockState.cancelRejects = false;
    await useAlarmStore.getState().cancelAlarm(FIRST);
    expect(mockDb().prepare("SELECT id FROM alarms WHERE id = ?").get(FIRST)).toBeUndefined();
    expect(pendingId()).toBeNull();
    await arm(SECOND);
    ring(SECOND);
    mockState.calls = [];
    await useAlarmStore.getState().completeAlarm(SECOND);

    expect(mockState.calls).toEqual(expect.arrayContaining(EFFECTS));
  });

  it("does not block after a cancel of all alarms whose clear failed", async () => {
    await arm(FIRST);
    ring(FIRST);
    mockState.clearFails = true;
    await useAlarmStore.getState().cancelAllAlarms();

    mockState.clearFails = false;
    await arm(SECOND);
    ring(SECOND);
    mockState.calls = [];
    await useAlarmStore.getState().completeAlarm(SECOND);

    expect(mockState.calls).toEqual(expect.arrayContaining(EFFECTS));
  });
});

describe("a pending challenge whose alarm is not completed", () => {
  it("still owns the ring: another alarm neither takes nor clears it", async () => {
    await arm(FIRST);
    ring(FIRST);
    await arm(SECOND);
    ring(SECOND);
    expect(pendingId()).toBe(FIRST);

    mockState.calls = [];
    await useAlarmStore.getState().completeAlarm(SECOND);

    expect(mockState.calls).not.toEqual(expect.arrayContaining(["stopAllAlarmEffects"]));
    expect(mockState.calls).not.toContain("cancelAllBackups");
    expect(mockState.calls).not.toContain("clearPendingChallenge");
    expect(pendingId()).toBe(FIRST);
  });

  it("survives the sweep of its own alarm row", async () => {
    await arm(FIRST);
    ring(FIRST);
    sweep(FIRST);
    expect(pendingId()).toBe(FIRST);
  });

  // Cancelling an alarm whose challenge is open keeps the challenge.
  it("survives a cancel of its own alarm", async () => {
    await arm(FIRST);
    ring(FIRST);
    await useAlarmStore.getState().cancelAlarmsByType(ScheduledAlarmType.FAJR);
    expect(pendingId()).toBe(FIRST);
  });

  it("survives the sweep of another, completed alarm", async () => {
    await arm(SECOND);
    await useAlarmStore.getState().completeAlarm(SECOND);
    await arm(FIRST);
    ring(FIRST);
    sweep(SECOND);
    expect(pendingId()).toBe(FIRST);
  });
});

// The observer records a challenge on its own queue, so it can land between
// the store's mark of the finished alarm and its clear.
describe("a challenge recorded while another alarm completes", () => {
  it("is guarded by the owner id the iOS clear receives", () => {
    const module = readFileSync(
      join(REPO_ROOT, "modules/expo-alarm/ios/ExpoAlarmModule.swift"),
      "utf8"
    );
    expect(module).toContain("AlarmDatabase.shared.clearPendingChallenge(ownerId: ownerId)");
  });

  it("is not cleared by the finished alarm's clear", async () => {
    await arm(FIRST);
    await arm(SECOND);
    ring(FIRST);
    mockState.afterMark = () => ring(SECOND);
    await useAlarmStore.getState().completeAlarm(FIRST);
    expect(pendingId()).toBe(SECOND);
    const second = mockDb().prepare("SELECT completed FROM alarms WHERE id = ?").get(SECOND);
    expect(second && mockNumber(second, "completed")).toBe(0);
  });
});
