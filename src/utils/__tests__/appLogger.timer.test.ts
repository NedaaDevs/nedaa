// The flush timer runs only while a buffer holds entries, so importing the
// logger leaves no open handle behind.
const mockFiles = new Map<string, string>();
const mockFailure = { nextWrite: false };

jest.mock("expo-file-system", () => {
  class Directory {
    exists = true;
    create = () => undefined;
    list = () => [];
  }
  class File {
    name: string;
    constructor(_dir: unknown, name: string) {
      this.name = name;
    }
    get exists() {
      return mockFiles.has(this.name);
    }
    create = () => mockFiles.set(this.name, "");
    textSync = () => mockFiles.get(this.name) ?? "";
    writeSync = (text: string) => {
      if (mockFailure.nextWrite) {
        mockFailure.nextWrite = false;
        throw new Error("disk full");
      }
      mockFiles.set(this.name, text);
    };
    delete = () => mockFiles.delete(this.name);
  }
  return { File, Directory, Paths: { document: "doc", cache: "cache" } };
});

const FLUSH_INTERVAL = 5_000;

const loadLogger = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AppLogger } = require("@/utils/appLogger") as typeof import("@/utils/appLogger");
  return AppLogger;
};

describe("the log flush timer", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetModules();
    mockFiles.clear();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test("does not run before anything is logged", () => {
    loadLogger().create("timer-idle");
    expect(jest.getTimerCount()).toBe(0);
  });

  test("starts on the first entry and writes it on the next tick", () => {
    const log = loadLogger().create("timer-write");
    log.i("Test", "first");
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(FLUSH_INTERVAL);
    expect(mockFiles.get("timer-write.log")).toContain("[INFO] Test: first");
  });

  test("stops once every buffer is written", () => {
    const log = loadLogger().create("timer-stop");
    log.i("Test", "first");
    jest.advanceTimersByTime(FLUSH_INTERVAL);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("starts again for a later entry", () => {
    const log = loadLogger().create("timer-again");
    log.i("Test", "first");
    jest.advanceTimersByTime(FLUSH_INTERVAL);
    log.w("Test", "second");
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(FLUSH_INTERVAL);
    expect(mockFiles.get("timer-again.log")).toContain("[WARN] Test: second");
  });

  test("keeps running while a write fails, so no entry is lost", () => {
    const log = loadLogger().create("timer-retry");
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockFailure.nextWrite = true;
    try {
      log.i("Test", "kept");
      jest.advanceTimersByTime(FLUSH_INTERVAL);
      expect(jest.getTimerCount()).toBe(1);
      jest.advanceTimersByTime(FLUSH_INTERVAL);
      expect(mockFiles.get("timer-retry.log")).toContain("[INFO] Test: kept");
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      error.mockRestore();
    }
  });
});
