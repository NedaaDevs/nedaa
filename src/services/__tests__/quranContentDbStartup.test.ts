import { appGroupId as mockAppGroupId } from "@/constants/App";
import { QURAN_DB_NAME } from "@/constants/DB";

const mockDbDirectory = "/db";
const mockFiles = new Set<string>();
const mockOpenDatabaseAsync = jest.fn();
const mockGetContent = jest.fn();
const mockDownloadAsync = jest.fn();

jest.mock("expo-sqlite", () => ({
  defaultDatabaseDirectory: mockDbDirectory,
  openDatabaseAsync: (...args: unknown[]) => mockOpenDatabaseAsync(...args),
}));

jest.mock("expo-file-system", () => ({
  Directory: class {
    exists = true;
  },
  File: class {
    private readonly name: string;

    constructor(_dir: unknown, name: string) {
      this.name = name;
    }

    get exists() {
      return mockFiles.has(this.name);
    }

    textSync = () => "1";

    delete = () => mockFiles.delete(this.name);
  },
  Paths: { appleSharedContainers: { [mockAppGroupId]: { uri: mockDbDirectory } } },
  DownloadTask: class {
    downloadAsync = mockDownloadAsync;
  },
}));

jest.mock("react-native-zip-archive", () => ({ unzip: jest.fn() }));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { getContent: () => mockGetContent() },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

type ContentDb = typeof import("@/services/quran-content-db");

const loadDb = () => jest.requireActual<ContentDb>("@/services/quran-content-db").QuranContentDB;

describe("Quran content DB startup", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.resetAllMocks();
    mockFiles.clear();
    mockOpenDatabaseAsync.mockResolvedValue({ getFirstAsync: jest.fn() });
  });

  it("opens the installed, stamped DB without checking the remote manifest", async () => {
    mockFiles.add(QURAN_DB_NAME);
    mockFiles.add(`${QURAN_DB_NAME}.version`);
    const db = loadDb();

    await db.warmInstalledContentDb();

    expect(mockOpenDatabaseAsync).toHaveBeenCalledWith(
      QURAN_DB_NAME,
      expect.anything(),
      mockDbDirectory
    );
    expect(db.isContentDbReady()).toBe(true);
    expect(mockGetContent).not.toHaveBeenCalled();
    expect(mockDownloadAsync).not.toHaveBeenCalled();

    await db.openQuranDb();
    await db.openQuranDb();
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(mockGetContent).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("skips an unstamped install (DB file present: %s)", async (exists) => {
    if (exists) mockFiles.add(QURAN_DB_NAME);
    const db = loadDb();

    await db.warmInstalledContentDb();

    expect(mockOpenDatabaseAsync).not.toHaveBeenCalled();
    expect(mockGetContent).not.toHaveBeenCalled();
    expect(mockDownloadAsync).not.toHaveBeenCalled();
  });

  it("swallows an SQLite open failure", async () => {
    mockFiles.add(QURAN_DB_NAME);
    mockFiles.add(`${QURAN_DB_NAME}.version`);
    mockOpenDatabaseAsync.mockRejectedValueOnce(new Error("SQLite open failed"));
    const db = loadDb();

    await expect(db.warmInstalledContentDb()).resolves.toBeUndefined();

    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(db.isContentDbReady()).toBe(false);
    expect(mockDownloadAsync).not.toHaveBeenCalled();
  });
});
