import * as SQLite from "expo-sqlite";
import { getDirectory } from "@/services/db";
import { createSerializedDatabase } from "@/utils/serializedDatabase";
import { AppLogger } from "@/utils/appLogger";
import {
  BACKGROUND_EVENT,
  TASK_RESULT,
  type BackgroundEvent,
  type TaskResult,
} from "@/constants/BackgroundTask";
import { LOG_EVENT } from "@/constants/LogEvents";
import { TASK_LOG_OP, type TaskLogOp } from "@/constants/logEvents/backgroundTasks";
import { ExpoDiagnosticsModule } from "../../modules/expo-diagnostics/src";

const BG_LOG_DB_NAME = "background_task_logs.db";
const TABLE_NAME = "task_logs";
const OPEN_RUNS_TABLE = "open_runs";
// Large enough that a burst of runs cannot push the previous days out of a report.
export const MAX_LOG_ENTRIES = 500;
const RUN_ID_LENGTH = 8;
const RESULTS_SQL = Object.values(TASK_RESULT)
  .map((result) => `'${result}'`)
  .join(", ");

export type TaskLogEntry = {
  id: number;
  /** UTC, in SQLite's `YYYY-MM-DD HH:MM:SS[.SSS]` shape. */
  timestamp: string;
  task_name: string;
  action: string;
  result: TaskResult;
  details: string | null;
  duration_ms: number | null;
  /** The run the row belongs to; null outside a run, and on rows older than run ids. */
  run_id: string | null;
  /** How many identical rows in a row this one stands for. */
  repeats: number;
  /** When the last of the folded rows was written; null for a single row. */
  last_timestamp: string | null;
};

type OpenRun = { run_id: string; started_at: string };

type Row = Pick<
  TaskLogEntry,
  "task_name" | "action" | "result" | "details" | "duration_ms" | "run_id"
>;

// Every timestamp comes from this one clock: JS wall time in UTC, written in
// the shape SQLite's datetime('now') gives, which older rows and readers use.
const now = (): string => new Date().toISOString().replace("T", " ").replace("Z", "");

const newRunId = (): string =>
  Math.random()
    .toString(36)
    .slice(2, 2 + RUN_ID_LENGTH)
    .padEnd(RUN_ID_LENGTH, "0");

// Columns added after the table first shipped; an older table gains them in place.
const ADDED_COLUMNS: [name: string, sql: string][] = [
  ["run_id", "run_id TEXT"],
  ["repeats", "repeats INTEGER NOT NULL DEFAULT 1"],
  ["last_timestamp", "last_timestamp TEXT"],
];

const sdb = createSerializedDatabase(async () => {
  const db = await SQLite.openDatabaseAsync(
    BG_LOG_DB_NAME,
    { useNewConnection: true },
    await getDirectory()
  );
  await db.execAsync(
    `PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      task_name TEXT NOT NULL,
      action TEXT NOT NULL,
      result TEXT NOT NULL CHECK(result IN (${RESULTS_SQL})),
      details TEXT,
      duration_ms INTEGER
    );
    CREATE TABLE IF NOT EXISTS ${OPEN_RUNS_TABLE} (
      run_id TEXT PRIMARY KEY,
      task_name TEXT NOT NULL,
      started_at TEXT NOT NULL
    );`
  );
  const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${TABLE_NAME})`);
  const present = new Set(columns.map((c) => c.name));
  for (const [name, sql] of ADDED_COLUMNS) {
    if (!present.has(name)) await db.execAsync(`ALTER TABLE ${TABLE_NAME} ADD COLUMN ${sql}`);
  }
  return db;
});

const sameRow = (a: Row, b: Row): boolean =>
  a.task_name === b.task_name &&
  a.action === b.action &&
  a.result === b.result &&
  a.details === b.details &&
  a.duration_ms === b.duration_ms &&
  a.run_id === b.run_id;

// A row identical to the newest one folds into it, so a burst keeps one row
// and its count rather than pushing older rows out.
const writeRow = async (db: SQLite.SQLiteDatabase, row: Row): Promise<void> => {
  const stamp = now();
  const newest = await db.getFirstAsync<TaskLogEntry>(
    `SELECT * FROM ${TABLE_NAME} ORDER BY id DESC LIMIT 1`
  );
  if (newest && sameRow(newest, row)) {
    await db.runAsync(
      `UPDATE ${TABLE_NAME} SET repeats = repeats + 1, last_timestamp = ? WHERE id = ?`,
      stamp,
      newest.id
    );
    return;
  }
  await db.runAsync(
    `INSERT INTO ${TABLE_NAME} (timestamp, task_name, action, result, details, duration_ms, run_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    stamp,
    row.task_name,
    row.action,
    row.result,
    row.details,
    row.duration_ms,
    row.run_id
  );
  await db.runAsync(
    `DELETE FROM ${TABLE_NAME} WHERE id NOT IN (SELECT id FROM ${TABLE_NAME} ORDER BY id DESC LIMIT ?)`,
    MAX_LOG_ENTRIES
  );
};

// A failed table operation goes to the app log; the row itself is lost.
const reportFailure = (op: TaskLogOp) => (error: unknown) => {
  AppLogger.event(LOG_EVENT.TASK_LOG_FAILED, { op }, error);
};

// The run in progress in this process; rows written meanwhile carry its id.
let currentRunId: string | null = null;

export const BackgroundTaskLog = {
  // A failed open rejects, so launch set-up names its step.
  initialize: () => sdb.run(async () => {}),

  log: (
    taskName: string,
    action: BackgroundEvent,
    result: TaskResult,
    details?: string,
    durationMs?: number,
    runId = currentRunId
  ) =>
    sdb
      .run((db) =>
        writeRow(db, {
          task_name: taskName,
          action,
          result,
          details: details ?? null,
          duration_ms: durationMs ?? null,
          run_id: runId,
        })
      )
      .catch(reportFailure(TASK_LOG_OP.WRITE)),

  /**
   * Opens a run and writes its `task_started` row before the task's work.
   * A run an earlier process opened and never finished gets its
   * `run_unfinished` row first. The id is set before the first await, so a
   * row written in the same tick already carries it.
   */
  startRun: async (taskName: string): Promise<string> => {
    const runId = newRunId();
    currentRunId = runId;
    await sdb
      .run(async (db) => {
        const stale = await db.getAllAsync<OpenRun>(
          `SELECT run_id, started_at FROM ${OPEN_RUNS_TABLE} WHERE task_name = ? ORDER BY started_at`,
          taskName
        );
        for (const run of stale) {
          await writeRow(db, {
            task_name: taskName,
            action: BACKGROUND_EVENT.RUN_UNFINISHED,
            result: TASK_RESULT.FAILED,
            details: `started ${run.started_at}, no end row`,
            duration_ms: null,
            run_id: run.run_id,
          });
        }
        await db.runAsync(`DELETE FROM ${OPEN_RUNS_TABLE} WHERE task_name = ?`, taskName);
        await db.runAsync(
          `INSERT INTO ${OPEN_RUNS_TABLE} (run_id, task_name, started_at) VALUES (?, ?, ?)`,
          runId,
          taskName,
          now()
        );
        await writeRow(db, {
          task_name: taskName,
          action: BACKGROUND_EVENT.TASK_STARTED,
          result: TASK_RESULT.SUCCESS,
          details: null,
          duration_ms: null,
          run_id: runId,
        });
      })
      .catch(reportFailure(TASK_LOG_OP.START_RUN));
    return runId;
  },

  /** Closes a run that reached its end; only a run left open is reported as unfinished. */
  finishRun: async (runId: string): Promise<void> => {
    if (currentRunId === runId) currentRunId = null;
    await sdb
      .run((db) => db.runAsync(`DELETE FROM ${OPEN_RUNS_TABLE} WHERE run_id = ?`, runId))
      .catch(reportFailure(TASK_LOG_OP.FINISH_RUN));
  },

  getRecentLogs: (limit: number = 50): Promise<TaskLogEntry[]> =>
    sdb
      .run((db) =>
        db.getAllAsync<TaskLogEntry>(`SELECT * FROM ${TABLE_NAME} ORDER BY id DESC LIMIT ?`, limit)
      )
      .catch((error: unknown) => {
        reportFailure(TASK_LOG_OP.READ)(error);
        return [] as TaskLogEntry[];
      }),

  clearLogs: () =>
    sdb
      .run((db) => db.runAsync(`DELETE FROM ${TABLE_NAME}`))
      .then(() => undefined)
      .catch(reportFailure(TASK_LOG_OP.CLEAR)),
};

/** One report line: time, run, task/action, result, then duration, repeats and details. */
export const formatTaskLogRow = (r: TaskLogEntry): string =>
  `${r.timestamp}` +
  (r.run_id ? ` run=${r.run_id}` : "") +
  ` ${r.task_name}/${r.action}: ${r.result}` +
  (r.duration_ms != null ? ` (${r.duration_ms}ms)` : "") +
  (r.repeats > 1 ? ` x${r.repeats} until ${r.last_timestamp ?? "?"}` : "") +
  (r.details ? ` — ${r.details}` : "");

// Surface the background-task history in shared diagnostic bundles — it's the key
// evidence for "prayer times didn't update" reports and lives outside the file logger.
AppLogger.registerReportSection("background-tasks", async () => {
  const rows = await BackgroundTaskLog.getRecentLogs(MAX_LOG_ENTRIES);
  return rows
    .map(formatTaskLogRow)
    .reverse() // oldest first, matching the .log files' chronology
    .join("\n");
});

// The worker-queue depth is the number that tells a serial backlog apart from duplicate
// concurrent roots; only the second floods the per-uid alarm ceiling. It lives outside the
// file logger, so it is registered as its own section.
const QUEUE_READ_TIMEOUT_MS = 2000;

const describeWorkerQueue = async (): Promise<string> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // buildReport awaits each section with no time bound and one of its callers is the
  // post-crash prompt, so a native read that never settles would hold up the whole report.
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), QUEUE_READ_TIMEOUT_MS);
  });

  try {
    const result = await Promise.race([ExpoDiagnosticsModule.readBackgroundWorkerQueue(), timeout]);

    if (result === "timeout") return "read timed out";
    if (result.status === "unsupported") return "no WorkManager on this platform";
    if (result.status === "error") return `read failed: ${result.message}`;

    const c = result.counts;
    return [
      `unique: ${c.uniqueName}`,
      `enqueued=${c.enqueued} running=${c.running} blocked=${c.blocked}`,
      `unfinished=${c.unfinished} total=${c.total}`,
      // Finished states are pruned after about a day, so this is a recent window.
      `finished(<=1d)=${c.succeeded + c.failed + c.cancelled} attempts: max=${c.maxRunAttemptCount}`,
    ].join("\n");
  } finally {
    if (timer) clearTimeout(timer);
  }
};

AppLogger.registerReportSection("background-worker-queue", describeWorkerQueue);
