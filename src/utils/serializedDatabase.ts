import type { SQLiteDatabase } from "expo-sqlite";

import { AppLogger } from "@/utils/appLogger";
import { createAsyncLock } from "@/utils/asyncLock";
import {
  appBackgroundTime,
  BackgroundTimeExpiredError,
  withBackgroundTime,
  type BackgroundTime,
} from "@/utils/backgroundTime";
import {
  closeWithBackgroundTime,
  createUnclosedConnections,
  isAlreadyClosed,
} from "@/utils/closeDatabase";

const log = AppLogger.create("db");
const LOG_TAG = "SerializedDatabase";

const BACKGROUND_WORK_NAME = "SerializedDatabase.run";
const BACKGROUND_CLOSE_NAME = "SerializedDatabase.close";
// An interrupt only stops a statement already stepping, so it repeats until
// the operation settles.
const INTERRUPT_REPEAT_MS = 25;

// The connection methods run() and close() call themselves.
type Connection = Pick<
  SQLiteDatabase,
  "interruptSync" | "isInTransactionSync" | "execAsync" | "closeAsync"
>;

// Stops the running statement; a write's whole transaction rolls back. Throws
// only while the connection closes, which needs nothing more.
const interrupt = (db: Connection) => {
  try {
    db.interruptSync();
  } catch {
    // Closing: the connection releases its locks as it closes.
  }
};

// Once time has run out, every method called on the connection fails before
// it reaches SQLite, so no statement starts after the interrupt. The check is
// made at the call, so a method read earlier is stopped too. Methods run with
// `this` as the gated connection, so the statements they issue are gated.
const gate = <D extends object>(db: D, isExpired: () => boolean): D =>
  new Proxy(db, {
    get: (target, key, receiver) => {
      const value: unknown = Reflect.get(target, key, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]): unknown => {
        if (!isExpired()) return Reflect.apply(value, receiver, args);
        const error = new BackgroundTimeExpiredError();
        if (typeof key === "string" && key.endsWith("Sync")) throw error;
        return Promise.reject(error);
      };
    },
  });

// A transaction must never outlive run(): its lock would stay held.
const rollBackOpenTransaction = async (db: Connection) => {
  try {
    if (db.isInTransactionSync()) await db.execAsync("ROLLBACK");
  } catch (error) {
    log.e(LOG_TAG, "ROLLBACK failed, transaction may still hold its lock", error as Error);
  }
};

// One connection whose operations run one at a time: a run() callback's
// statements never interleave with another run()'s on this connection. It
// orders nothing on other connections, in this process or another. Use
// withTransactionAsync inside run(): withExclusiveTransactionAsync opens a
// second connection, outside the background time and the interrupt.
export type SerializedDatabase<D extends Connection = SQLiteDatabase> = {
  run: <T>(operation: (db: D) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};

export const createSerializedDatabase = <D extends Connection = SQLiteDatabase>(
  open: () => Promise<D>,
  backgroundTime: BackgroundTime = appBackgroundTime
): SerializedDatabase<D> => {
  const lock = createAsyncLock();
  let dbPromise: Promise<D> | null = null;
  // Connections whose close failed while they may still hold their locks.
  const unclosed = createUnclosedConnections(BACKGROUND_CLOSE_NAME, backgroundTime);
  // Set while a kept connection fails its retries, so run() warns once until
  // a retry, in run() or close(), releases it.
  let keptOpen = false;
  const retryKept = async (): Promise<void> => {
    if (!unclosed.hasKept()) return;
    const released = await unclosed.closeAll();
    if (!released && !keptOpen) {
      log.w(LOG_TAG, "a kept connection is still open; opening beside it");
    }
    keptOpen = !released;
  };

  const getDb = (): Promise<D> => {
    if (!dbPromise) {
      dbPromise = open().catch((error: unknown) => {
        dbPromise = null; // reset so the next run() retries the open
        throw error;
      });
    }
    return dbPromise;
  };

  // Each operation keeps background time while it runs: iOS kills an app
  // suspended with a lock held on a file in the App Group. When the time runs
  // out first, the operation is interrupted and its transaction rolled back.
  const run = <T>(operation: (db: D) => Promise<T>): Promise<T> =>
    lock(() =>
      withBackgroundTime(
        BACKGROUND_WORK_NAME,
        async () => {
          let db: D | null = null;
          let expired = false;
          let repeat: ReturnType<typeof setInterval> | null = null;
          const stopListening = backgroundTime.onExpire(() => {
            if (expired) return;
            expired = true;
            const connection = db;
            const when = connection ? "during" : "before";
            log.w(LOG_TAG, `background time ran out ${when} an operation`);
            if (!connection) return;
            interrupt(connection);
            repeat = setInterval(() => interrupt(connection), INTERRUPT_REPEAT_MS);
          });
          let failed = false;
          try {
            await retryKept();
            db = await getDb();
            if (expired) throw new BackgroundTimeExpiredError();
            return await operation(gate(db, () => expired));
          } catch (error) {
            failed = true;
            throw error;
          } finally {
            stopListening();
            if (repeat !== null) clearInterval(repeat);
            if (db && (failed || expired)) await rollBackOpenTransaction(db);
          }
        },
        backgroundTime
      )
    );

  // A refusal never reaches closeAsync, so the connection stays attached for a
  // later close. A failed close detaches it but keeps it, as it may still be
  // open with its locks: the next run() or close() retries that close first,
  // and the next run() opens a fresh connection. A close that finds the
  // connection already closed counts as done. A kept connection that fails
  // its retry fails close() too, after the current one closes. Every run()
  // has settled under the lock, so the open has settled too.
  const close = (): Promise<void> =>
    lock(async () => {
      const keptClosed = !unclosed.hasKept() || (await unclosed.closeAll());
      if (keptClosed) keptOpen = false;
      const current = dbPromise;
      if (current) {
        const db = await current.catch(() => null);
        try {
          if (db) await closeWithBackgroundTime(db, BACKGROUND_CLOSE_NAME, backgroundTime);
        } catch (error) {
          if (error instanceof BackgroundTimeExpiredError) throw error;
          dbPromise = null;
          // A connection already closed holds nothing, so its close is done.
          if (!isAlreadyClosed(error)) {
            if (db) unclosed.keep(db);
            throw error;
          }
        }
        dbPromise = null;
      }
      if (!keptClosed) throw new Error("a kept connection is still open");
    });

  return { run, close };
};
