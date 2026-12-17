import type { LogArea, LogEventSpec, LogLevel } from "@/constants/LogEvents";

// LogEvents.ts spreads this file into LOG_EVENT, so it imports types only: a
// value import would read LOG_AREA before LogEvents.ts has defined it.

/** The background-task table operation that failed. */
export const TASK_LOG_OP = {
  WRITE: "write",
  READ: "read",
  CLEAR: "clear",
  START_RUN: "start_run",
  FINISH_RUN: "finish_run",
} as const;
export type TaskLogOp = (typeof TASK_LOG_OP)[keyof typeof TASK_LOG_OP];

export const BACKGROUND_TASK_LOG_EVENT = {
  /** The background-task table refused an operation; the row it held is lost. */
  TASK_LOG_FAILED: {
    name: "background.task_log_failed",
    area: "app" satisfies LogArea,
    level: "WARN" satisfies LogLevel,
    fields: { op: TASK_LOG_OP },
  },
} as const satisfies Record<string, LogEventSpec>;
