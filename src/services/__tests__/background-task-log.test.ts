import { DatabaseSync } from "node:sqlite";

import { BACKGROUND_EVENT, TASK_RESULT } from "@/constants/BackgroundTask";
import { LOG_EVENT } from "@/constants/LogEvents";
import { TASK_LOG_OP } from "@/constants/logEvents/backgroundTasks";
import type * as TaskLogModule from "@/services/background-task-log";

// The task table on Node's SQLite, behind expo-sqlite's async calls. The
// database outlives a module reload, which stands in for a new process.
let mockDb = new DatabaseSync(":memory:");
let mockOpenFails = false;
const mockEvent = jest.fn();
const mockSections = new Map<string, () => Promise<string>>();

jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: async () => {
    if (mockOpenFails) throw new Error("unable to open database file");
    return {
      execAsync: async (sql: string) => {
        mockDb.exec(sql);
      },
      runAsync: async (sql: string, ...params: (string | number | null)[]) =>
        mockDb.prepare(sql).run(...params),
      getAllAsync: async (sql: string, ...params: (string | number | null)[]) =>
        mockDb.prepare(sql).all(...params),
      getFirstAsync: async (sql: string, ...params: (string | number | null)[]) =>
        mockDb.prepare(sql).get(...params) ?? null,
    };
  },
}));
jest.mock("@/services/db", () => ({ getDirectory: async () => undefined }));
// One operation at a time, as the real wrapper runs them.
jest.mock("@/utils/serializedDatabase", () => ({
  createSerializedDatabase: <D>(open: () => Promise<D>) => {
    let db: Promise<D> | null = null;
    let tail: Promise<unknown> = Promise.resolve();
    return {
      run: <T>(operation: (d: D) => Promise<T>): Promise<T> => {
        const next = tail.then(async () => operation(await (db ??= open())));
        tail = next.catch(() => undefined);
        return next;
      },
    };
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: (...args: unknown[]) => mockEvent(...args),
    registerReportSection: (name: string, provider: () => Promise<string>) =>
      mockSections.set(name, provider),
  },
}));
jest.mock("../../../modules/expo-diagnostics/src", () => ({ ExpoDiagnosticsModule: {} }));

const TASK = "dev.nedaa.app.background-refresh";

/** A fresh copy of the module: what a new process sees. */
const load = (): typeof TaskLogModule => {
  let mod: typeof TaskLogModule | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual<typeof TaskLogModule>("@/services/background-task-log");
  });
  return mod!;
};

/** Every row, oldest first. */
const allRows = () =>
  mockDb.prepare("SELECT * FROM task_logs ORDER BY id").all() as TaskLogModule.TaskLogEntry[];

beforeEach(() => {
  mockDb = new DatabaseSync(":memory:");
  mockOpenFails = false;
  mockEvent.mockClear();
  mockSections.clear();
});

describe("runs", () => {
  it("writes a did-not-finish row at the next start for a run that never ended", async () => {
    const first = load().BackgroundTaskLog;
    const lost = await first.startRun(TASK);
    await first.log(TASK, BACKGROUND_EVENT.FETCHING_PRAYER_TIMES, TASK_RESULT.SUCCESS);
    // The process dies here: no finishRun.

    const second = load().BackgroundTaskLog;
    const next = await second.startRun(TASK);

    expect(allRows().map((r) => [r.action, r.result, r.run_id])).toEqual([
      [BACKGROUND_EVENT.TASK_STARTED, TASK_RESULT.SUCCESS, lost],
      [BACKGROUND_EVENT.FETCHING_PRAYER_TIMES, TASK_RESULT.SUCCESS, lost],
      [BACKGROUND_EVENT.RUN_UNFINISHED, TASK_RESULT.FAILED, lost],
      [BACKGROUND_EVENT.TASK_STARTED, TASK_RESULT.SUCCESS, next],
    ]);
    expect(next).not.toBe(lost);
  });

  it("reports an unfinished run once only", async () => {
    await load().BackgroundTaskLog.startRun(TASK);
    const second = load().BackgroundTaskLog;
    await second.finishRun(await second.startRun(TASK));
    await load().BackgroundTaskLog.startRun(TASK);

    const unfinished = allRows().filter((r) => r.action === BACKGROUND_EVENT.RUN_UNFINISHED);
    expect(unfinished).toHaveLength(1);
  });

  it("writes no did-not-finish row for a run that ended", async () => {
    const first = load().BackgroundTaskLog;
    await first.finishRun(await first.startRun(TASK));
    await load().BackgroundTaskLog.startRun(TASK);

    expect(allRows().some((r) => r.action === BACKGROUND_EVENT.RUN_UNFINISHED)).toBe(false);
  });

  it("tags the rows written during a run with its id, and none after it", async () => {
    const { BackgroundTaskLog } = load();
    const runId = BackgroundTaskLog.startRun(TASK);
    // Written in the same tick as the start, as a joining invocation is.
    void BackgroundTaskLog.log(TASK, BACKGROUND_EVENT.RUN_COALESCED, TASK_RESULT.SKIPPED);
    const id = await runId;
    await BackgroundTaskLog.finishRun(id);
    await BackgroundTaskLog.log(TASK, BACKGROUND_EVENT.REGISTERED, TASK_RESULT.SUCCESS);

    expect(allRows().map((r) => [r.action, r.run_id])).toEqual([
      [BACKGROUND_EVENT.TASK_STARTED, id],
      [BACKGROUND_EVENT.RUN_COALESCED, id],
      [BACKGROUND_EVENT.REGISTERED, null],
    ]);
  });
  it("stores the explicit run id on a join queued during cleanup", async () => {
    const { BackgroundTaskLog } = load();
    const id = await BackgroundTaskLog.startRun(TASK);

    const cleanup = BackgroundTaskLog.finishRun(id);
    const join = BackgroundTaskLog.log(
      TASK,
      BACKGROUND_EVENT.RUN_COALESCED,
      TASK_RESULT.SKIPPED,
      undefined,
      undefined,
      id
    );
    await Promise.all([cleanup, join]);

    expect(allRows().map((r) => [r.action, r.run_id])).toEqual([
      [BACKGROUND_EVENT.TASK_STARTED, id],
      [BACKGROUND_EVENT.RUN_COALESCED, id],
    ]);
  });
});

describe("rows", () => {
  it("keeps the newest 500 rows", async () => {
    const { BackgroundTaskLog, MAX_LOG_ENTRIES } = load();
    for (let i = 0; i < 520; i++) {
      await BackgroundTaskLog.log(
        TASK,
        BACKGROUND_EVENT.DATA_SUFFICIENT,
        TASK_RESULT.SKIPPED,
        `${i}`
      );
    }

    const rows = allRows();
    expect(MAX_LOG_ENTRIES).toBe(500);
    expect(rows).toHaveLength(500);
    expect(rows[0].details).toBe("20");
    expect(rows[499].details).toBe("519");
  });

  it("folds identical rows in a row into one with a count", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-17T03:00:00.000Z") });
    try {
      const { BackgroundTaskLog } = load();
      const coalesced = () =>
        BackgroundTaskLog.log(TASK, BACKGROUND_EVENT.RUN_COALESCED, TASK_RESULT.SKIPPED, "joined");
      await coalesced();
      jest.setSystemTime(new Date("2026-12-17T03:00:01.000Z"));
      await coalesced();
      jest.setSystemTime(new Date("2026-12-17T03:00:02.500Z"));
      await coalesced();
      await BackgroundTaskLog.log(TASK, BACKGROUND_EVENT.REGISTERED, TASK_RESULT.SUCCESS);
      await coalesced();

      expect(allRows().map((r) => [r.action, r.repeats, r.timestamp, r.last_timestamp])).toEqual([
        [BACKGROUND_EVENT.RUN_COALESCED, 3, "2026-12-17 03:00:00.000", "2026-12-17 03:00:02.500"],
        [BACKGROUND_EVENT.REGISTERED, 1, "2026-12-17 03:00:02.500", null],
        [BACKGROUND_EVENT.RUN_COALESCED, 1, "2026-12-17 03:00:02.500", null],
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("does not fold rows that differ in details", async () => {
    const { BackgroundTaskLog } = load();
    await BackgroundTaskLog.log(TASK, BACKGROUND_EVENT.HYDRATION_TIMEOUT, TASK_RESULT.SKIPPED, "a");
    await BackgroundTaskLog.log(TASK, BACKGROUND_EVENT.HYDRATION_TIMEOUT, TASK_RESULT.SKIPPED, "b");

    expect(allRows().map((r) => r.repeats)).toEqual([1, 1]);
  });

  it("stamps every row and run from the JS clock, in SQLite's datetime shape", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-17T03:04:05.678Z") });
    try {
      const first = load().BackgroundTaskLog;
      await first.startRun(TASK);
      await load().BackgroundTaskLog.startRun(TASK);

      const rows = allRows();
      expect(rows.every((r) => r.timestamp === "2026-12-17 03:04:05.678")).toBe(true);
      expect(rows[1].details).toBe("started 2026-12-17 03:04:05.678, no end row");
    } finally {
      jest.useRealTimers();
    }
  });

  it("adds the new columns to a table from an older version, keeping its rows", async () => {
    mockDb.exec(`CREATE TABLE task_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      task_name TEXT NOT NULL, action TEXT NOT NULL, result TEXT NOT NULL,
      details TEXT, duration_ms INTEGER
    );
    INSERT INTO task_logs (timestamp, task_name, action, result)
      VALUES ('2026-12-01 10:00:00', '${TASK}', 'task_completed', 'success');`);

    const { BackgroundTaskLog } = load();
    await BackgroundTaskLog.log(TASK, BACKGROUND_EVENT.REGISTERED, TASK_RESULT.SUCCESS);

    expect(allRows().map((r) => [r.timestamp, r.repeats, r.run_id])).toEqual([
      ["2026-12-01 10:00:00", 1, null],
      [expect.any(String), 1, null],
    ]);
  });
});

describe("failures", () => {
  it("sends a failed write to the app log, not the console", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      mockOpenFails = true;
      const { BackgroundTaskLog } = load();

      await BackgroundTaskLog.log(TASK, BACKGROUND_EVENT.REGISTERED, TASK_RESULT.SUCCESS);

      expect(mockEvent).toHaveBeenCalledWith(
        LOG_EVENT.TASK_LOG_FAILED,
        { op: TASK_LOG_OP.WRITE },
        expect.any(Error)
      );
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("still returns the run id when the start row cannot be written", async () => {
    mockOpenFails = true;
    const { BackgroundTaskLog } = load();

    await expect(BackgroundTaskLog.startRun(TASK)).resolves.toEqual(expect.any(String));
    expect(mockEvent).toHaveBeenCalledWith(
      LOG_EVENT.TASK_LOG_FAILED,
      { op: TASK_LOG_OP.START_RUN },
      expect.any(Error)
    );
  });
});

describe("report section", () => {
  it("prints each row with its run, count and details, oldest first", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-17T03:00:00.000Z") });
    try {
      const { BackgroundTaskLog } = load();
      const runId = await BackgroundTaskLog.startRun(TASK);
      await BackgroundTaskLog.log(
        TASK,
        BACKGROUND_EVENT.RUN_COALESCED,
        TASK_RESULT.SKIPPED,
        "joined"
      );
      await BackgroundTaskLog.log(
        TASK,
        BACKGROUND_EVENT.RUN_COALESCED,
        TASK_RESULT.SKIPPED,
        "joined"
      );

      const text = await mockSections.get("background-tasks")!();

      expect(text.split("\n")).toEqual([
        `2026-12-17 03:00:00.000 run=${runId} ${TASK}/task_started: success`,
        `2026-12-17 03:00:00.000 run=${runId} ${TASK}/run_coalesced: skipped x2 until 2026-12-17 03:00:00.000 — joined`,
      ]);
    } finally {
      jest.useRealTimers();
    }
  });
});
