import type { LogEvent, LogEventFields, LogEventNamed } from "@/constants/LogEvents";

export const safeLogEvent = <
  E extends LogEvent,
  F extends LogEventFields<LogEventNamed<E["name"]>>,
>(
  event: E,
  fields: F & Record<Exclude<keyof F, keyof LogEventNamed<E["name"]>["fields"]>, never>,
  error?: unknown
): void => {
  try {
    // Load on failure so synchronous hydration can run while the logger loads its debug store.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AppLogger } = require("@/utils/appLogger") as typeof import("@/utils/appLogger");
    AppLogger.event<E, F>(event, fields, error);
  } catch {
    // Diagnostics leave the caller's result intact.
  }
};
