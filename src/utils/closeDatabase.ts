import type { SQLiteDatabase } from "expo-sqlite";

import { SQLITE_CLOSED_RESOURCE } from "@/constants/DB";
import { AppLogger } from "@/utils/appLogger";
import {
  appBackgroundTime,
  BackgroundTimeExpiredError,
  withBackgroundTime,
  type BackgroundTime,
} from "@/utils/backgroundTime";

const log = AppLogger.create("db");

type Closable = Pick<SQLiteDatabase, "closeAsync">;

// Android derives the code from the exception's class name, which a minified
// build can rename, so the message is the second signal.
export const isAlreadyClosed = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && error.code === SQLITE_CLOSED_RESOURCE.CODE) return true;
  return (
    "message" in error &&
    typeof error.message === "string" &&
    error.message.includes(SQLITE_CLOSED_RESOURCE.MESSAGE)
  );
};

/**
 * Closes `db` inside background time: closing the last WAL connection may
 * checkpoint under a lock on an App Group file. Throws
 * BackgroundTimeExpiredError, with `db` still open, when time is refused.
 */
export const closeWithBackgroundTime = (
  db: Closable,
  name: string,
  time: BackgroundTime = appBackgroundTime
): Promise<void> =>
  withBackgroundTime(
    name,
    async () => {
      // A close cannot be interrupted: expo-sqlite refuses while closing.
      // Its checkpoint is passive, so it never waits on another connection.
      const stopListening = time.onExpire(() => {
        log.w(name, "background time ran out during a close");
      });
      try {
        await db.closeAsync();
      } finally {
        stopListening();
      }
    },
    time
  );

/**
 * Closes `db`; true once its files are safe to delete or replace, also when
 * it was already closed. A caller
 * that unlinks them must honour false: unlinking a file whose WAL index is
 * still mapped raises SIGBUS in the next reader.
 */
export const closeForReplacement = async (
  db: Closable,
  name: string,
  time: BackgroundTime = appBackgroundTime
): Promise<boolean> => {
  try {
    await closeWithBackgroundTime(db, name, time);
    return true;
  } catch (error) {
    if (error instanceof BackgroundTimeExpiredError) {
      log.w(name, "background time refused, connection kept open");
    } else if (isAlreadyClosed(error)) {
      log.w(name, "connection was already closed");
      return true;
    } else {
      log.e(name, "closeAsync failed, file replacement unsafe", error as Error);
    }
    return false;
  }
};

/**
 * Connections whose close did not happen, kept so a later call closes them.
 * Calls run one at a time, so no connection is closed twice.
 */
export const createUnclosedConnections = (
  name: string,
  time: BackgroundTime = appBackgroundTime
) => {
  const unclosed = new Set<Closable>();
  let previous: Promise<unknown> = Promise.resolve();
  const closeKept = async (): Promise<boolean> => {
    for (const db of [...unclosed]) {
      if (await closeForReplacement(db, name, time)) unclosed.delete(db);
    }
    return unclosed.size === 0;
  };
  return {
    /** Keeps `db` for the next `closeAll`, without closing it now. */
    keep: (db: Closable) => {
      unclosed.add(db);
    },
    /** True while a connection waits for its close. */
    hasKept: () => unclosed.size > 0,
    /** Closes `db` and every kept connection; true once none is left open. */
    closeAll: (db?: Closable | null): Promise<boolean> => {
      if (db) unclosed.add(db);
      const run = previous.then(closeKept);
      previous = run.catch(() => undefined);
      return run;
    },
  };
};
