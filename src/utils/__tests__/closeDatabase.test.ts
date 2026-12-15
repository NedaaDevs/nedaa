import { SQLITE_CLOSED_RESOURCE } from "@/constants/DB";
import { BACKGROUND_TIME_REFUSED, BackgroundTimeExpiredError } from "@/utils/backgroundTime";
import {
  closeForReplacement,
  closeWithBackgroundTime,
  createUnclosedConnections,
} from "@/utils/closeDatabase";

jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log } };
});
const mockLog = jest
  .requireMock<{ AppLogger: { create: () => Record<"d" | "i" | "w" | "e", jest.Mock> } }>(
    "@/utils/appLogger"
  )
  .AppLogger.create();

// Background time whose begin and expiry the test controls.
const makeTime = (events: string[] = []) => {
  const listeners = new Set<() => void>();
  return {
    begin: jest.fn((_name: string): number | null => {
      events.push("begin");
      return 4;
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

// What expo-sqlite throws from a connection that is already closed.
const closedError = () =>
  Object.assign(new Error(SQLITE_CLOSED_RESOURCE.MESSAGE), {
    code: SQLITE_CLOSED_RESOURCE.CODE,
  });

const makeDb = (events: string[] = []) => ({
  closeAsync: jest.fn(async () => {
    events.push("close");
  }),
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe("closeWithBackgroundTime", () => {
  it("closes inside background time", async () => {
    const events: string[] = [];
    const time = makeTime(events);
    await closeWithBackgroundTime(makeDb(events), "Test.close", time);
    expect(events).toEqual(["begin", "close", "end 4"]);
    expect(time.begin).toHaveBeenCalledWith("Test.close");
    expect(time.listenerCount()).toBe(0);
  });

  it("leaves the connection open when background time is refused", async () => {
    const db = makeDb();
    const time = { ...makeTime(), begin: jest.fn(() => BACKGROUND_TIME_REFUSED) };
    await expect(closeWithBackgroundTime(db, "Test.close", time)).rejects.toBeInstanceOf(
      BackgroundTimeExpiredError
    );
    expect(db.closeAsync).not.toHaveBeenCalled();
  });

  // A close cannot be interrupted, so its overrun is only recorded.
  it("logs a close that background time runs out during", async () => {
    const time = makeTime();
    let finish = () => {};
    const db = {
      closeAsync: jest.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    };
    const closing = closeWithBackgroundTime(db, "Test.close", time);
    await Promise.resolve();
    time.expire();
    finish();
    await closing;
    expect(mockLog.w).toHaveBeenCalledWith("Test.close", "background time ran out during a close");
  });
});

describe("closeForReplacement", () => {
  it("answers true once the connection is closed", async () => {
    await expect(closeForReplacement(makeDb(), "Test.close", makeTime())).resolves.toBe(true);
  });

  it("answers false, as a warning, when background time is refused", async () => {
    const time = { ...makeTime(), begin: jest.fn(() => BACKGROUND_TIME_REFUSED) };
    await expect(closeForReplacement(makeDb(), "Test.close", time)).resolves.toBe(false);
    expect(mockLog.w).toHaveBeenCalledWith(
      "Test.close",
      "background time refused, connection kept open"
    );
    expect(mockLog.e).not.toHaveBeenCalled();
  });

  // Nothing maps its files any more.
  it("answers true for a connection that is already closed", async () => {
    const db = { closeAsync: jest.fn(() => Promise.reject(closedError())) };
    await expect(closeForReplacement(db, "Test.close", makeTime())).resolves.toBe(true);
    expect(mockLog.e).not.toHaveBeenCalled();
  });

  it("answers true when only the code says the connection is closed", async () => {
    const error = Object.assign(new Error("closed"), { code: SQLITE_CLOSED_RESOURCE.CODE });
    const db = { closeAsync: jest.fn(() => Promise.reject(error)) };
    await expect(closeForReplacement(db, "Test.close", makeTime())).resolves.toBe(true);
  });

  // A minified Android build can rename the class the code is derived from.
  it("answers true when only the message says the connection is closed", async () => {
    const db = {
      closeAsync: jest.fn(() => Promise.reject(new Error(SQLITE_CLOSED_RESOURCE.MESSAGE))),
    };
    await expect(closeForReplacement(db, "Test.close", makeTime())).resolves.toBe(true);
  });

  it("answers false for a failure that is not an Error", async () => {
    const db = { closeAsync: jest.fn(() => Promise.reject("database is locked")) };
    await expect(closeForReplacement(db, "Test.close", makeTime())).resolves.toBe(false);
  });

  it("answers false, as an error, when the close fails", async () => {
    const failure = new Error("database is locked");
    const db = { closeAsync: jest.fn(async () => Promise.reject(failure)) };
    await expect(closeForReplacement(db, "Test.close", makeTime())).resolves.toBe(false);
    expect(mockLog.e).toHaveBeenCalledWith(
      "Test.close",
      "closeAsync failed, file replacement unsafe",
      failure
    );
  });
});

describe("createUnclosedConnections", () => {
  // Refuses the first `refusals` begins, then gives time.
  const refusingTime = (refusals: number) => {
    let left = refusals;
    return {
      ...makeTime(),
      begin: jest.fn(() => (left-- > 0 ? BACKGROUND_TIME_REFUSED : 4)),
    };
  };

  it("keeps a connection whose close was refused and closes it next time", async () => {
    const db = makeDb();
    const unclosed = createUnclosedConnections("Test.close", refusingTime(1));
    await expect(unclosed.closeAll(db)).resolves.toBe(false);
    expect(db.closeAsync).not.toHaveBeenCalled();
    await expect(unclosed.closeAll()).resolves.toBe(true);
    expect(db.closeAsync).toHaveBeenCalledTimes(1);
  });

  it("stops keeping a connection that turns out already closed", async () => {
    const db = { closeAsync: jest.fn(() => Promise.reject(closedError())) };
    const unclosed = createUnclosedConnections("Test.close", makeTime());
    unclosed.keep(db);
    expect(unclosed.hasKept()).toBe(true);
    await expect(unclosed.closeAll()).resolves.toBe(true);
    expect(unclosed.hasKept()).toBe(false);
    await unclosed.closeAll();
    expect(db.closeAsync).toHaveBeenCalledTimes(1);
  });

  it("keeps a connection without closing it until the next call", async () => {
    const db = makeDb();
    const unclosed = createUnclosedConnections("Test.close", makeTime());
    unclosed.keep(db);
    expect(db.closeAsync).not.toHaveBeenCalled();
    await expect(unclosed.closeAll()).resolves.toBe(true);
    expect(db.closeAsync).toHaveBeenCalledTimes(1);
  });

  it("answers true with nothing to close", async () => {
    await expect(createUnclosedConnections("Test.close", makeTime()).closeAll()).resolves.toBe(
      true
    );
  });

  // Two overlapping calls must not close one connection twice.
  it("closes each connection once when calls overlap", async () => {
    const db = makeDb();
    const unclosed = createUnclosedConnections("Test.close", refusingTime(1));
    const first = unclosed.closeAll(db);
    const second = unclosed.closeAll(db);
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
    expect(db.closeAsync).toHaveBeenCalledTimes(1);
  });
});
