// In-memory expo-file-system: each file's size by its path, and the progress
// events a download reports, as iOS sends them.
type MockProgress = { bytesWritten: bigint; totalBytes: bigint };
const mockFs: {
  files: Map<string, number>;
  onDownloaded?: () => void;
  failMoveFrom?: string;
  progress: MockProgress[];
} = {
  files: new Map(),
  progress: [],
};

jest.mock("expo-file-system", () => {
  class File {
    uri: string;
    constructor(directory: string, name: string) {
      this.uri = `${directory}/${name}`;
    }
    get exists() {
      return mockFs.files.has(this.uri);
    }
    get size() {
      return mockFs.files.get(this.uri) ?? 0;
    }
    delete() {
      mockFs.files.delete(this.uri);
    }
    // As on device: a move fails onto an existing file and takes the new path.
    async move(destination: File) {
      if (this.uri === mockFs.failMoveFrom || destination.exists) throw new Error("move failed");
      mockFs.files.set(destination.uri, this.size);
      mockFs.files.delete(this.uri);
      this.uri = destination.uri;
    }
  }
  class DownloadTask {
    file: File;
    onProgress: (event: MockProgress) => void;
    constructor(_url: string, file: File, options: { onProgress: (e: MockProgress) => void }) {
      this.file = file;
      this.onProgress = options.onProgress;
    }
    async downloadAsync() {
      mockFs.progress.forEach((event) => this.onProgress(event));
      mockFs.files.set(this.file.uri, 6_073_000);
      mockFs.onDownloaded?.();
      return { uri: this.file.uri };
    }
  }
  return { File, DownloadTask, Paths: { cache: "/cache", document: "/doc" } };
});

jest.mock("@/services/cities-db", () => ({
  invalidateCitiesDb: jest.fn(),
  holdForInstall: jest.fn(),
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// eslint-disable-next-line import/first -- imports follow the hoisted mocks
import { CITIES_PACK_BYTES } from "@/constants/Cities";
// eslint-disable-next-line import/first
import { CITIES_DB_NAME } from "@/constants/DB";
// eslint-disable-next-line import/first
import { holdForInstall, invalidateCitiesDb } from "@/services/cities-db";
// eslint-disable-next-line import/first
import { downloadCitiesPack } from "@/services/cities-download";

const PACK = `/doc/${CITIES_DB_NAME}`;
const OLD_PACK_BYTES = 5_000_000;
const installed = () => mockFs.files.has(PACK);
const download = () => downloadCitiesPack({ onProgress: jest.fn() });

beforeEach(() => {
  mockFs.files.clear();
  mockFs.onDownloaded = undefined;
  mockFs.failMoveFrom = undefined;
  mockFs.progress = [];
  jest.mocked(invalidateCitiesDb).mockReset();
  jest.mocked(holdForInstall).mockReset();
});

describe("downloadCitiesPack", () => {
  // A read during the swap must not reopen the file being deleted.
  it("holds reads off the database from the close until the new file lands", async () => {
    const held: boolean[] = [];
    jest.mocked(holdForInstall).mockImplementation((on) => void held.push(on));
    jest.mocked(invalidateCitiesDb).mockImplementation(async () => {
      expect(held).toEqual([true]);
      return true;
    });

    await download();

    expect(held).toEqual([true, false]);
  });

  it("lets reads back when the install fails", async () => {
    jest.mocked(invalidateCitiesDb).mockResolvedValue(false);

    await expect(download()).rejects.toThrow();

    expect(jest.mocked(holdForInstall).mock.calls).toEqual([[true], [false]]);
  });

  it("installs the pack once the open connection lets go", async () => {
    jest.mocked(invalidateCitiesDb).mockResolvedValue(true);

    await download();

    expect(installed()).toBe(true);
  });

  it("replaces an installed pack and leaves no file of the swap behind", async () => {
    jest.mocked(invalidateCitiesDb).mockResolvedValue(true);
    mockFs.files.set(PACK, OLD_PACK_BYTES);
    mockFs.files.set(`${PACK}-wal`, 10);

    await download();

    expect([...mockFs.files.entries()]).toEqual([[PACK, 6_073_000]]);
  });

  it("keeps the old pack whole when the move beside it fails", async () => {
    jest.mocked(invalidateCitiesDb).mockResolvedValue(true);
    mockFs.files.set(PACK, OLD_PACK_BYTES);
    mockFs.failMoveFrom = `/cache/${CITIES_DB_NAME}.download`;

    await expect(download()).rejects.toThrow("move failed");

    expect(mockFs.files.get(PACK)).toBe(OLD_PACK_BYTES);
  });

  it("puts the old pack back when the new one cannot take its place", async () => {
    jest.mocked(invalidateCitiesDb).mockResolvedValue(true);
    mockFs.files.set(PACK, OLD_PACK_BYTES);
    mockFs.failMoveFrom = `${PACK}.incoming`;

    await expect(download()).rejects.toThrow("move failed");

    expect(mockFs.files.get(PACK)).toBe(OLD_PACK_BYTES);
    expect(mockFs.files.has(`${PACK}.previous`)).toBe(false);
  });

  // The store reads a resolve as installed; a kept connection is a failure.
  it("fails, leaving the pack uninstalled, while the connection stays open", async () => {
    jest.mocked(invalidateCitiesDb).mockResolvedValue(false);

    await expect(download()).rejects.toThrow();

    expect(installed()).toBe(false);
  });

  // A newer download shares the staging file; a cancelled one installs nothing.
  it("installs nothing when cancelled once the transfer is done", async () => {
    jest.mocked(invalidateCitiesDb).mockResolvedValue(true);
    const cancel = new AbortController();
    mockFs.onDownloaded = () => cancel.abort();

    await expect(
      downloadCitiesPack({ onProgress: jest.fn(), signal: cancel.signal })
    ).rejects.toThrow();

    expect(installed()).toBe(false);
    expect(invalidateCitiesDb).not.toHaveBeenCalled();
  });

  it("installs nothing when cancelled while the open connection closes", async () => {
    const cancel = new AbortController();
    jest.mocked(invalidateCitiesDb).mockImplementation(async () => {
      cancel.abort();
      return true;
    });

    await expect(
      downloadCitiesPack({ onProgress: jest.fn(), signal: cancel.signal })
    ).rejects.toThrow();

    expect(installed()).toBe(false);
  });
});

describe("downloadCitiesPack progress", () => {
  // The open connection lets go, so the install step completes.
  beforeEach(() => {
    jest.mocked(invalidateCitiesDb).mockResolvedValue(true);
  });

  it("reports iOS BigInt byte counts as numbers", async () => {
    mockFs.progress = [
      { bytesWritten: BigInt(1_000), totalBytes: BigInt(4_000) },
      { bytesWritten: BigInt(2_000), totalBytes: BigInt(4_000) },
    ];
    const onProgress = jest.fn();

    await downloadCitiesPack({ onProgress });

    expect(onProgress.mock.calls).toEqual([
      [{ receivedBytes: 1_000, totalBytes: 4_000 }],
      [{ receivedBytes: 2_000, totalBytes: 4_000 }],
    ]);
  });

  it("falls back to the declared pack size when the BigInt total is -1", async () => {
    mockFs.progress = [{ bytesWritten: BigInt(1_000), totalBytes: BigInt(-1) }];
    const onProgress = jest.fn();

    await downloadCitiesPack({ onProgress });

    expect(onProgress).toHaveBeenCalledWith({
      receivedBytes: 1_000,
      totalBytes: CITIES_PACK_BYTES,
    });
  });
});
