import type { SQLiteDatabase } from "expo-sqlite";

import { SQLITE_CLOSED_RESOURCE } from "@/constants/DB";
import { BACKGROUND_TIME_REFUSED, BackgroundTimeExpiredError } from "@/utils/backgroundTime";
import { createSerializedDatabase } from "@/utils/serializedDatabase";

// Logging starts the logger's flush timer, which the timer tests would count.
jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log } };
});
const mockLog = jest
  .requireMock<{ AppLogger: { create: () => Record<"d" | "i" | "w" | "e", jest.Mock> } }>(
    "@/utils/appLogger"
  )
  .AppLogger.create();

const KEPT_OPEN = "a kept connection is still open; opening beside it";

// Background time whose expiry the test fires by hand.
const makeTime = (events: string[] = []) => {
  const listeners = new Set<() => void>();
  return {
    begin: jest.fn((_name: string): number | null => {
      events.push("begin");
      return 7;
    }),
    end: jest.fn((id: number) => {
      events.push(`end ${id}`);
    }),
    onExpire: jest.fn((listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    expire: () => listeners.forEach((listener) => listener()),
    listenerCount: () => listeners.size,
  };
};

const deferred = <T = void>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((resolveWith, rejectWith) => {
    resolve = resolveWith;
    reject = rejectWith;
  });
  return { promise, resolve, reject };
};

const flush = () => new Promise((r) => setImmediate(r));

// The parts of SQLiteDatabase the wrapper touches.
type FakeDb = Pick<
  SQLiteDatabase,
  "interruptSync" | "isInTransactionSync" | "execAsync" | "closeAsync"
>;

const makeFakeDb = () =>
  ({
    interruptSync: jest.fn(),
    isInTransactionSync: jest.fn(() => false),
    execAsync: jest.fn(async (_sql: string) => {}),
    closeAsync: jest.fn(async () => {}),
  }) satisfies FakeDb;

describe("createSerializedDatabase", () => {
  it("serializes concurrent run() calls (peak depth = 1)", async () => {
    const sdb = createSerializedDatabase(async () => makeFakeDb());
    let inFlight = 0;
    let peak = 0;
    const op = () =>
      sdb.run(async () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight -= 1;
      });
    await Promise.all([op(), op(), op(), op(), op()]);
    expect(peak).toBe(1);
  });

  it("releases the lock when an operation throws", async () => {
    const sdb = createSerializedDatabase(async () => makeFakeDb());
    await expect(
      sdb.run(async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    const result = await sdb.run(async () => "ok");
    expect(result).toBe("ok");
  });

  it("opens the connection exactly once across many runs", async () => {
    const open = jest.fn(async () => makeFakeDb());
    const sdb = createSerializedDatabase(open);
    await Promise.all([sdb.run(async () => {}), sdb.run(async () => {}), sdb.run(async () => {})]);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("retries open after a failed open", async () => {
    const open = jest
      .fn()
      .mockRejectedValueOnce(new Error("open failed"))
      .mockResolvedValue(makeFakeDb());
    const sdb = createSerializedDatabase(open);
    await expect(sdb.run(async () => "x")).rejects.toThrow("open failed");
    await expect(sdb.run(async () => "y")).resolves.toBe("y");
    expect(open).toHaveBeenCalledTimes(2);
  });

  // iOS kills an app suspended while it holds an App Group file lock.
  it("keeps background time from before the operation until it settles", async () => {
    const events: string[] = [];
    const time = makeTime(events);
    const sdb = createSerializedDatabase(async () => makeFakeDb(), time);
    await sdb.run(async () => {
      events.push("operation");
    });
    await expect(
      sdb.run(async () => {
        events.push("failing operation");
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    expect(events).toEqual(["begin", "operation", "end 7", "begin", "failing operation", "end 7"]);
  });

  it("runs the operation when no background time is granted", async () => {
    const time = { ...makeTime(), begin: jest.fn(() => null) };
    const sdb = createSerializedDatabase(async () => makeFakeDb(), time);
    await expect(sdb.run(async () => "ran")).resolves.toBe("ran");
    expect(time.end).not.toHaveBeenCalled();
  });

  it("interrupts the running statement when background time runs out", async () => {
    const events: string[] = [];
    const time = makeTime(events);
    const statement = deferred();
    const db = {
      ...makeFakeDb(),
      interruptSync: jest.fn(() => {
        events.push("interrupt");
        statement.reject(new Error("interrupted"));
      }),
      isInTransactionSync: jest.fn(() => true),
      execAsync: jest.fn(async (sql: string) => {
        events.push(sql);
      }),
    };
    const sdb = createSerializedDatabase(async () => db, time);
    const running = sdb.run(async () => {
      events.push("operation");
      await statement.promise;
    });
    await new Promise((r) => setTimeout(r, 0));
    time.expire();
    await expect(running).rejects.toThrow("interrupted");
    expect(events).toEqual(["begin", "operation", "interrupt", "ROLLBACK", "end 7"]);
    expect(time.listenerCount()).toBe(0);
  });

  it("rolls back a transaction a failed operation left open", async () => {
    const time = makeTime();
    const db = {
      ...makeFakeDb(),
      isInTransactionSync: jest.fn(() => true),
      execAsync: jest.fn(async () => {}),
    };
    const sdb = createSerializedDatabase(async () => db, time);
    await expect(
      sdb.run(async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    expect(db.execAsync).toHaveBeenCalledWith("ROLLBACK");
  });

  it("leaves a settled operation's connection alone after expiry", async () => {
    const time = makeTime();
    const db = { ...makeFakeDb(), interruptSync: jest.fn() };
    const sdb = createSerializedDatabase(async () => db, time);
    await sdb.run(async () => {});
    time.expire();
    expect(db.interruptSync).not.toHaveBeenCalled();
  });

  it("does not throw when the connection is closing as time runs out", async () => {
    const time = makeTime();
    const statement = deferred();
    const db = {
      ...makeFakeDb(),
      interruptSync: jest.fn(() => {
        throw new Error("closing");
      }),
      isInTransactionSync: jest.fn(() => false),
    };
    const sdb = createSerializedDatabase(async () => db, time);
    const running = sdb.run(() => statement.promise);
    await new Promise((r) => setTimeout(r, 0));
    expect(() => time.expire()).not.toThrow();
    statement.reject(new Error("done"));
    await expect(running).rejects.toThrow("done");
    expect(time.end).toHaveBeenCalledWith(7);
  });

  // Closing the last WAL connection may checkpoint under an exclusive lock.
  it("keeps background time while it closes the connection", async () => {
    const events: string[] = [];
    const time = makeTime(events);
    const db = {
      ...makeFakeDb(),
      closeAsync: jest.fn(async () => {
        events.push("close");
      }),
    };
    const sdb = createSerializedDatabase(async () => db, time);
    await sdb.run(async () => {});
    events.length = 0;
    await sdb.close();
    expect(events).toEqual(["begin", "close", "end 7"]);
  });

  // A busy close leaves the connection open with its locks: the next run()
  // opens a fresh one and retries the close of the old one first.
  it("keeps a connection whose close failed open, retries it, and reopens", async () => {
    const busy = {
      ...makeFakeDb(),
      closeAsync: jest
        .fn<Promise<void>, []>()
        .mockRejectedValueOnce(new Error("database is locked"))
        .mockResolvedValue(undefined),
    };
    const fresh = makeFakeDb();
    const open = jest.fn<Promise<FakeDb>, []>().mockResolvedValueOnce(busy);
    open.mockResolvedValueOnce(fresh);
    const sdb = createSerializedDatabase(open, makeTime());
    await sdb.run(async () => {});
    await expect(sdb.close()).rejects.toThrow("database is locked");
    await sdb.run((db) => db.execAsync("SELECT 1"));
    expect(busy.closeAsync).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledTimes(2);
    expect(busy.execAsync).not.toHaveBeenCalled();
    expect(fresh.execAsync).toHaveBeenCalledWith("SELECT 1");
  });

  // A kept connection that still fails to close may hold its locks.
  it("rejects close() while a kept connection still fails to close", async () => {
    const busy = {
      ...makeFakeDb(),
      closeAsync: jest.fn(() => Promise.reject(new Error("database is locked"))),
    };
    const fresh = makeFakeDb();
    const open = jest.fn<Promise<FakeDb>, []>().mockResolvedValueOnce(busy);
    open.mockResolvedValueOnce(fresh);
    const sdb = createSerializedDatabase(open, makeTime());
    await sdb.run(async () => {});
    await expect(sdb.close()).rejects.toThrow("database is locked");
    await sdb.run(async () => {});
    await expect(sdb.close()).rejects.toThrow("a kept connection is still open");
    expect(fresh.closeAsync).toHaveBeenCalledTimes(1);
  });

  // Each run() opens beside the kept connection while its close fails.
  it("warns once while a kept connection stays open", async () => {
    const busy = {
      ...makeFakeDb(),
      closeAsync: jest.fn(() => Promise.reject(new Error("database is locked"))),
    };
    const open = jest.fn<Promise<FakeDb>, []>().mockResolvedValueOnce(busy);
    open.mockResolvedValue(makeFakeDb());
    const sdb = createSerializedDatabase(open, makeTime());
    await sdb.run(async () => {});
    await expect(sdb.close()).rejects.toThrow("database is locked");
    mockLog.w.mockClear();
    await sdb.run(async () => {});
    await sdb.run(async () => {});
    await sdb.run(async () => {});
    expect(busy.closeAsync).toHaveBeenCalledTimes(4);
    expect(mockLog.w.mock.calls.filter(([, message]) => message === KEPT_OPEN)).toHaveLength(1);
  });

  // A later stuck connection is a new case and warns again.
  it("warns again for a stuck connection after close() released the last", async () => {
    const busy = {
      ...makeFakeDb(),
      closeAsync: jest
        .fn<Promise<void>, []>()
        .mockRejectedValueOnce(new Error("database is locked"))
        .mockRejectedValueOnce(new Error("database is locked"))
        .mockResolvedValue(undefined),
    };
    const stuck = {
      ...makeFakeDb(),
      closeAsync: jest.fn(() => Promise.reject(new Error("database is locked"))),
    };
    const open = jest.fn<Promise<FakeDb>, []>().mockResolvedValueOnce(busy);
    open.mockResolvedValueOnce(stuck).mockResolvedValue(makeFakeDb());
    const sdb = createSerializedDatabase(open, makeTime());
    await sdb.run(async () => {});
    await expect(sdb.close()).rejects.toThrow("database is locked");
    mockLog.w.mockClear();
    await sdb.run(async () => {});
    await expect(sdb.close()).rejects.toThrow("database is locked");
    await sdb.run(async () => {});
    expect(mockLog.w.mock.calls.filter(([, message]) => message === KEPT_OPEN)).toHaveLength(2);
  });

  // A closed connection fails every statement, so run() must not reuse it.
  it("reopens, and retries no more, after a close of a closed connection", async () => {
    const closed = Object.assign(new Error(SQLITE_CLOSED_RESOURCE.MESSAGE), {
      code: SQLITE_CLOSED_RESOURCE.CODE,
    });
    const gone = { ...makeFakeDb(), closeAsync: jest.fn(() => Promise.reject(closed)) };
    const fresh = makeFakeDb();
    const open = jest.fn<Promise<FakeDb>, []>().mockResolvedValueOnce(gone);
    open.mockResolvedValueOnce(fresh);
    const sdb = createSerializedDatabase(open, makeTime());
    await sdb.run(async () => {});
    await expect(sdb.close()).resolves.toBeUndefined();
    await sdb.run((db) => db.execAsync("SELECT 1"));
    await sdb.run(async () => {});
    expect(gone.closeAsync).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(2);
    expect(fresh.execAsync).toHaveBeenCalledWith("SELECT 1");
  });

  // A task about to end protects no one who joins it.
  it("refuses to start while background time is running out", async () => {
    const time = { ...makeTime(), begin: jest.fn(() => BACKGROUND_TIME_REFUSED) };
    const open = jest.fn(async () => makeFakeDb());
    const operation = jest.fn(async () => {});
    const sdb = createSerializedDatabase(open, time);
    await expect(sdb.run(operation)).rejects.toBeInstanceOf(BackgroundTimeExpiredError);
    expect(open).not.toHaveBeenCalled();
    expect(operation).not.toHaveBeenCalled();
    expect(time.end).not.toHaveBeenCalled();
  });

  it("never runs an operation whose time ran out while the connection opened", async () => {
    const time = makeTime();
    const opening = deferred<FakeDb>();
    const operation = jest.fn(async () => {});
    const sdb = createSerializedDatabase(() => opening.promise, time);
    const running = sdb.run(operation);
    await flush();
    time.expire();
    opening.resolve(makeFakeDb());
    await expect(running).rejects.toBeInstanceOf(BackgroundTimeExpiredError);
    expect(operation).not.toHaveBeenCalled();
    expect(time.end).toHaveBeenCalledWith(7);
  });

  it("stops a transaction whose time ran out between two statements", async () => {
    const time = makeTime();
    const between = deferred();
    const db = {
      ...makeFakeDb(),
      interruptSync: jest.fn(),
      isInTransactionSync: jest.fn(() => true),
      execAsync: jest.fn(async (_sql: string) => {}),
      runAsync: jest.fn(async (_sql: string) => {}),
    };
    const sdb = createSerializedDatabase(async () => db, time);
    const running = sdb.run(async (conn) => {
      await conn.execAsync("BEGIN");
      await between.promise;
      await conn.runAsync("INSERT INTO t VALUES (1)");
      await conn.execAsync("COMMIT");
    });
    await flush();
    time.expire();
    between.resolve();
    await expect(running).rejects.toBeInstanceOf(BackgroundTimeExpiredError);
    expect(db.runAsync).not.toHaveBeenCalled();
    expect(db.execAsync.mock.calls.map(([sql]) => sql)).toEqual(["BEGIN", "ROLLBACK"]);
    expect(time.end).toHaveBeenCalledWith(7);
  });

  it("stops a method read before the time ran out", async () => {
    const time = makeTime();
    const between = deferred();
    const db = { ...makeFakeDb(), runAsync: jest.fn(async (_sql: string) => {}) };
    const sdb = createSerializedDatabase(async () => db, time);
    const running = sdb.run(async (conn) => {
      const run = conn.runAsync;
      await between.promise;
      await run("INSERT INTO t VALUES (1)");
    });
    await flush();
    time.expire();
    between.resolve();
    await expect(running).rejects.toBeInstanceOf(BackgroundTimeExpiredError);
    expect(db.runAsync).not.toHaveBeenCalled();
  });

  it("throws at once from a synchronous method after the time ran out", async () => {
    const time = makeTime();
    const between = deferred();
    const db = {
      ...makeFakeDb(),
      isInTransactionSync: jest.fn(() => true),
      getAllSync: jest.fn((_sql: string) => []),
    };
    const sdb = createSerializedDatabase(async () => db, time);
    let thrown: unknown = null;
    const running = sdb.run(async (conn) => {
      await between.promise;
      try {
        conn.getAllSync("SELECT 1");
      } catch (error) {
        thrown = error;
        throw error;
      }
    });
    await flush();
    time.expire();
    between.resolve();
    await expect(running).rejects.toBeInstanceOf(BackgroundTimeExpiredError);
    expect(thrown).toBeInstanceOf(BackgroundTimeExpiredError);
    expect(db.getAllSync).not.toHaveBeenCalled();
    expect(db.execAsync).toHaveBeenCalledWith("ROLLBACK");
  });

  // withTransactionAsync's own BEGIN and COMMIT go through `this`.
  it("gates the statements a method issues on its own connection", async () => {
    const time = makeTime();
    const between = deferred();
    const db = {
      ...makeFakeDb(),
      isInTransactionSync: jest.fn(() => true),
      execAsync: jest.fn(async (_sql: string) => {}),
      async withTransactionAsync(this: FakeDb, task: () => Promise<void>) {
        await this.execAsync("BEGIN");
        await task();
        await this.execAsync("COMMIT");
      },
    };
    const sdb = createSerializedDatabase(async () => db, time);
    const running = sdb.run((conn) => conn.withTransactionAsync(() => between.promise));
    await flush();
    time.expire();
    between.resolve();
    await expect(running).rejects.toBeInstanceOf(BackgroundTimeExpiredError);
    expect(db.execAsync.mock.calls.map(([sql]) => sql)).toEqual(["BEGIN", "ROLLBACK"]);
  });

  it("logs a ROLLBACK that fails", async () => {
    const failure = new Error("disk I/O error");
    const db = {
      ...makeFakeDb(),
      isInTransactionSync: jest.fn(() => true),
      execAsync: jest.fn(async (_sql: string) => Promise.reject(failure)),
    };
    const sdb = createSerializedDatabase(async () => db, makeTime());
    await expect(
      sdb.run(async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    expect(mockLog.e).toHaveBeenCalledWith(
      "SerializedDatabase",
      "ROLLBACK failed, transaction may still hold its lock",
      failure
    );
  });

  // An interrupt is lost when no statement is stepping, so it repeats.
  it("keeps interrupting until the operation settles", async () => {
    jest.useFakeTimers();
    try {
      const time = makeTime();
      const statement = deferred();
      const db = {
        ...makeFakeDb(),
        interruptSync: jest.fn(),
        isInTransactionSync: jest.fn(() => false),
      };
      const sdb = createSerializedDatabase(async () => db, time);
      const running = sdb.run(() => statement.promise);
      for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
      time.expire();
      expect(db.interruptSync).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(100);
      expect(db.interruptSync.mock.calls.length).toBeGreaterThan(1);
      statement.reject(new Error("interrupted"));
      await expect(running).rejects.toThrow("interrupted");
      const calls = db.interruptSync.mock.calls.length;
      jest.advanceTimersByTime(1000);
      expect(db.interruptSync).toHaveBeenCalledTimes(calls);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("issues no ROLLBACK after a successful operation", async () => {
    const time = makeTime();
    const db = {
      ...makeFakeDb(),
      isInTransactionSync: jest.fn(() => false),
      execAsync: jest.fn(async (_sql: string) => {}),
    };
    const sdb = createSerializedDatabase(async () => db, time);
    await sdb.run(async (conn) => {
      await conn.execAsync("SELECT 1");
    });
    expect(db.execAsync.mock.calls.map(([sql]) => sql)).toEqual(["SELECT 1"]);
    expect(db.isInTransactionSync).not.toHaveBeenCalled();
  });

  it("refuses to close while background time is running out", async () => {
    const db = makeFakeDb();
    const time = makeTime();
    const sdb = createSerializedDatabase(async () => db, time);
    await sdb.run(async () => {});
    time.begin.mockReturnValueOnce(BACKGROUND_TIME_REFUSED);
    await expect(sdb.close()).rejects.toBeInstanceOf(BackgroundTimeExpiredError);
    expect(db.closeAsync).not.toHaveBeenCalled();
    await sdb.close();
    expect(db.closeAsync).toHaveBeenCalledTimes(1);
  });

  it("close() closes the connection and a later run() reopens", async () => {
    const db = makeFakeDb();
    const open = jest.fn(async () => db);
    const sdb = createSerializedDatabase(open);
    await sdb.run(async () => {});
    await sdb.close();
    expect(db.closeAsync).toHaveBeenCalledTimes(1);
    await sdb.run(async () => {});
    expect(open).toHaveBeenCalledTimes(2);
  });
});
