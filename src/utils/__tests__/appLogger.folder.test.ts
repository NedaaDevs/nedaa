// The log folder is built and created on first use, not on import.
const mockFiles = new Map<string, string>();
const mockDisk = {
  folderExists: false,
  constructorThrows: false,
  createFails: 0,
  built: 0,
  created: 0,
};

jest.mock("expo-file-system", () => {
  class Directory {
    constructor() {
      if (mockDisk.constructorThrows) throw new Error("no document folder");
      mockDisk.built += 1;
    }
    get exists() {
      return mockDisk.folderExists;
    }
    create = () => {
      if (mockDisk.createFails > 0) {
        mockDisk.createFails -= 1;
        throw new Error("folder not created");
      }
      mockDisk.created += 1;
      mockDisk.folderExists = true;
    };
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
    writeSync = (text: string) => mockFiles.set(this.name, text);
    delete = () => mockFiles.delete(this.name);
  }
  return { File, Directory, Paths: { document: "doc", cache: "cache" } };
});

const loadLogger = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AppLogger } = require("@/utils/appLogger") as typeof import("@/utils/appLogger");
  return AppLogger;
};

describe("the log folder", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetModules();
    mockFiles.clear();
    Object.assign(mockDisk, {
      folderExists: false,
      constructorThrows: false,
      createFails: 0,
      built: 0,
      created: 0,
    });
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test("is not touched when the logger is imported", () => {
    mockDisk.constructorThrows = true;
    expect(loadLogger).not.toThrow();
    expect(mockDisk.built).toBe(0);
  });

  test("is created on the first write and reused by later writes", () => {
    const logger = loadLogger();
    const log = logger.create("folder-once");
    expect(mockDisk.built).toBe(0);
    log.i("Test", "first");
    logger.flushAll();
    log.i("Test", "second");
    logger.flushAll();
    expect(mockDisk.built).toBe(1);
    expect(mockDisk.created).toBe(1);
    expect(mockFiles.get("folder-once.log")).toContain("[INFO] Test: second");
  });

  test("keeps the entries and builds the folder on the next write when building fails", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const logger = loadLogger();
      const log = logger.create("folder-rebuild");
      mockDisk.constructorThrows = true;
      log.i("Test", "kept");
      expect(() => logger.flushAll()).not.toThrow();
      expect(mockFiles.has("folder-rebuild.log")).toBe(false);
      mockDisk.constructorThrows = false;
      logger.flushAll();
      expect(mockDisk.built).toBe(1);
      expect(mockFiles.get("folder-rebuild.log")).toContain("[INFO] Test: kept");
    } finally {
      error.mockRestore();
    }
  });

  test("keeps the entries and tries again on the next write when creation fails", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      mockDisk.createFails = 1;
      const logger = loadLogger();
      const log = logger.create("folder-retry");
      log.i("Test", "kept");
      expect(() => logger.flushAll()).not.toThrow();
      expect(error).toHaveBeenCalledTimes(1);
      expect(mockFiles.has("folder-retry.log")).toBe(false);
      logger.flushAll();
      expect(mockDisk.created).toBe(1);
      expect(mockFiles.get("folder-retry.log")).toContain("[INFO] Test: kept");
    } finally {
      error.mockRestore();
    }
  });
});
