import { appGroupId as mockAppGroupId } from "@/constants/App";
import { QURAN_DB_NAME } from "@/constants/DB";
import { PlatformType } from "@/enums/app";

const mockDbDirectory = "/db";
const mockAppGroup: { uri?: string } = { uri: mockDbDirectory };
const versionFile = `${QURAN_DB_NAME}.version`;
const stagedFile = `${QURAN_DB_NAME}.next`;
const stagedVersionFile = `${stagedFile}.version`;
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
  Paths: { appleSharedContainers: { [mockAppGroupId]: mockAppGroup } },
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
    mockAppGroup.uri = mockDbDirectory;
    mockOpenDatabaseAsync.mockResolvedValue({ getFirstAsync: jest.fn() });
  });

  it.each([false, true])(
    "reports a blocking install only when required (stamped DB present: %s)",
    async (installed) => {
      if (installed) {
        mockFiles.add(QURAN_DB_NAME);
        mockFiles.add(versionFile);
      }
      const content = Promise.withResolvers<null>();
      mockGetContent.mockReturnValue(content.promise);
      const db = loadDb();
      const onDownload = jest.fn();
      const unsubscribe = db.subscribeToBlockingDownload(onDownload);

      const opening = db.openQuranDb();
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(onDownload).toHaveBeenCalledTimes(installed ? 0 : 1);
      unsubscribe();
      const onJoin = jest.fn();
      const unsubscribeJoin = db.subscribeToBlockingDownload(onJoin);
      expect(onJoin).toHaveBeenCalledTimes(installed ? 0 : 1);

      content.resolve(null);
      if (installed) {
        await expect(opening).resolves.toBeDefined();
      } else {
        await expect(opening).rejects.toThrow();
      }
      unsubscribeJoin();

      const afterOpen = jest.fn();
      db.subscribeToBlockingDownload(afterOpen)();
      expect(afterOpen).not.toHaveBeenCalled();
    }
  );

  it("opens the installed, stamped DB without checking the remote manifest", async () => {
    mockFiles.add(QURAN_DB_NAME);
    mockFiles.add(versionFile);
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

  it.each([false, true])(
    "preserves the install after a failed warm-up (probe failure: %s)",
    async (probeFailure) => {
      const installedFiles = [
        QURAN_DB_NAME,
        versionFile,
        `${QURAN_DB_NAME}-wal`,
        `${QURAN_DB_NAME}-shm`,
        stagedFile,
      ];
      installedFiles.forEach((file) => mockFiles.add(file));
      const failure = new Error("SQLite warm-up failed");
      const closeAsync = jest.fn();
      if (probeFailure) {
        mockOpenDatabaseAsync.mockResolvedValueOnce({
          getFirstAsync: jest.fn().mockRejectedValue(failure),
          closeAsync,
        });
      } else {
        mockOpenDatabaseAsync.mockRejectedValueOnce(failure);
      }
      const db = loadDb();

      await expect(db.warmInstalledContentDb()).resolves.toBeUndefined();

      expect(mockFiles).toEqual(new Set(installedFiles));
      expect(db.isContentDbReady()).toBe(false);
      expect(mockGetContent).not.toHaveBeenCalled();
      expect(mockDownloadAsync).not.toHaveBeenCalled();
      expect(closeAsync).toHaveBeenCalledTimes(probeFailure ? 1 : 0);

      await db.openQuranDb();
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(db.isContentDbReady()).toBe(true);
      expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(2);
      expect(mockGetContent).toHaveBeenCalledTimes(1);
      expect(mockDownloadAsync).not.toHaveBeenCalled();
    }
  );

  it("leaves a staged version marker for the foreground open", async () => {
    const files = [QURAN_DB_NAME, versionFile, stagedVersionFile];
    files.forEach((file) => mockFiles.add(file));
    const db = loadDb();

    await db.warmInstalledContentDb();

    expect(mockFiles).toEqual(new Set(files));
    expect(db.isContentDbReady()).toBe(false);
    expect(mockOpenDatabaseAsync).not.toHaveBeenCalled();
    expect(mockGetContent).not.toHaveBeenCalled();
    expect(mockDownloadAsync).not.toHaveBeenCalled();
  });

  it("shares an in-flight warm-up and checks for updates once after the open", async () => {
    mockFiles.add(QURAN_DB_NAME);
    mockFiles.add(versionFile);
    const connection = { getFirstAsync: jest.fn() };
    const open = Promise.withResolvers<typeof connection>();
    mockOpenDatabaseAsync.mockReturnValueOnce(open.promise);
    const db = loadDb();

    const warm = db.warmInstalledContentDb();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);

    const first = db.openQuranDb();
    const second = db.openQuranDb();
    expect(mockGetContent).not.toHaveBeenCalled();

    open.resolve(connection);
    await warm;
    await expect(first).resolves.toBe(connection);
    await expect(second).resolves.toBe(connection);
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(mockGetContent).toHaveBeenCalledTimes(1);
    expect(mockDownloadAsync).not.toHaveBeenCalled();
  });

  it("skips warming when the iOS app-group URI is missing", async () => {
    const { Platform } = jest.requireActual<typeof import("react-native")>("react-native");
    const platform = jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    mockAppGroup.uri = undefined;
    mockFiles.add(QURAN_DB_NAME);
    mockFiles.add(versionFile);
    const db = loadDb();

    try {
      await expect(db.warmInstalledContentDb()).resolves.toBeUndefined();

      expect(db.isContentDbReady()).toBe(false);
      expect(mockOpenDatabaseAsync).not.toHaveBeenCalled();
      expect(mockGetContent).not.toHaveBeenCalled();
      expect(mockDownloadAsync).not.toHaveBeenCalled();
    } finally {
      platform.restore();
    }
  });
});
