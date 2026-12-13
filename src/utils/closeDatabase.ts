import type { SQLiteDatabase } from "expo-sqlite";

import { AppLogger } from "@/utils/appLogger";
import {
  appBackgroundTime,
  BackgroundTimeExpiredError,
  withBackgroundTime,
  type BackgroundTime,
} from "@/utils/backgroundTime";

const log = AppLogger.create("db");

type Closable = Pick<SQLiteDatabase, "closeAsync">;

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
 * Closes `db`; true once its files are safe to delete or replace. A caller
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
    /** Closes `db` and every kept connection; true once none is left open. */
    closeAll: (db?: Closable | null): Promise<boolean> => {
      if (db) unclosed.add(db);
      const run = previous.then(closeKept);
      previous = run.catch(() => undefined);
      return run;
    },
  };
};
