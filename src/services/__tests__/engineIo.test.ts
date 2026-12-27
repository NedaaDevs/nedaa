import type { DownloadTaskOptions } from "expo-file-system";

import { expoEngineIo } from "@/services/quran-engine/engineIo";

// expo-file-system as the download path uses it: files by URI, and a task
// whose resume and download the test scripts.
const mockFiles = new Map<string, bigint>();
// Folders by URI, each with its entries; a trailing "/" marks a folder.
const mockDirs = new Map<string, string[]>();
const mockTask = {
  fromSavable: jest.fn(),
  resumeAsync: jest.fn(),
  downloadAsync: jest.fn(),
  created: [] as string[],
};
jest.mock("expo-file-system", () => {
  class MockPath {
    uri: string;
    constructor(mockUri: string) {
      this.uri = mockUri;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get size() {
      return mockFiles.get(this.uri);
    }
    get name() {
      return this.uri.split("/").pop();
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  }
  class MockFile extends MockPath {}
  class MockDirectory extends MockPath {
    get exists() {
      return mockDirs.has(this.uri);
    }
    // As below Android 8: an empty copy, and the folder stays where it was.
    rename(mockName: string) {
      mockDirs.set(`${this.uri.slice(0, this.uri.lastIndexOf("/"))}/${mockName}`, []);
    }
    // A folder moved onto one that exists lands inside it.
    moveSync(mockTo: MockDirectory) {
      const inside = mockDirs.get(mockTo.uri);
      const to = inside ? `${mockTo.uri}/${this.name}` : mockTo.uri;
      inside?.push(`${this.name}/`);
      mockDirs.set(to, mockDirs.get(this.uri) ?? []);
      mockDirs.delete(this.uri);
    }
    list() {
      return (mockDirs.get(this.uri) ?? []).map((entry) =>
        entry.endsWith("/")
          ? new MockDirectory(`${this.uri}/${entry.slice(0, -1)}`)
          : new MockFile(`${this.uri}/${entry}`)
      );
    }
  }
  class MockDownloadTask {
    constructor(_mockUrl: string, mockFile: MockFile) {
      mockTask.created.push(mockFile.uri);
    }
    static fromSavable = (...args: unknown[]) => mockTask.fromSavable(...args);
    resumeAsync = () => mockTask.resumeAsync();
    downloadAsync = () => mockTask.downloadAsync();
    savable = () => ({ url: "u", fileUri: "f", options: {}, resumeData: "r" });
    pause = jest.fn();
  }
  return {
    File: MockFile,
    Directory: MockDirectory,
    DownloadTask: MockDownloadTask,
    Paths: {
      document: { uri: "file:///doc/" },
      cache: { uri: "file:///cache/" },
      info: (mockUri: string) => ({
        exists: mockFiles.has(mockUri) || mockDirs.has(mockUri),
        isDirectory: mockDirs.has(mockUri),
      }),
    },
  };
});
jest.mock("react-native-zip-archive", () => ({ unzip: jest.fn() }));
jest.mock("@/utils/userAgent", () => ({ getUserAgent: () => "test" }));

const DEST = "file:///cache/engine-pages-v1.zip";
const start = (resumeState: string | null) =>
  expoEngineIo.download({ url: "https://x/p.zip", dest: DEST, resumeState, onProgress: jest.fn() });

beforeEach(() => {
  mockFiles.clear();
  mockDirs.clear();
  mockTask.created = [];
  jest.clearAllMocks();
});

describe("expoEngineIo", () => {
  it("renames a folder in its parent, with what it holds", () => {
    mockDirs.set("file:///doc/quran/engine/_staging-v1", ["001.qvp"]);
    expoEngineIo.renameFolder("file:///doc/quran/engine/_staging-v1", "v1");
    expect(mockDirs.get("file:///doc/quran/engine/v1")).toEqual(["001.qvp"]);
    expect(mockDirs.has("file:///doc/quran/engine/_staging-v1")).toBe(false);
  });

  it("never renames a folder onto a name in use, even by an empty folder", () => {
    mockDirs.set("file:///doc/quran/engine/v1", ["001.qvp"]);
    mockDirs.set("file:///doc/quran/engine/v2", []);
    expect(() => expoEngineIo.renameFolder("file:///doc/quran/engine/v1", "v2")).toThrow();
    expect(mockDirs.get("file:///doc/quran/engine/v1")).toEqual(["001.qvp"]);
    expect(mockDirs.get("file:///doc/quran/engine/v2")).toEqual([]);
  });

  it("lists only the folders directly in a folder", () => {
    mockDirs.set("file:///doc/quran/engine", ["v1/", "v2/", "notes.txt"]);
    expect(expoEngineIo.listFolders("file:///doc/quran/engine")).toEqual(["v1", "v2"]);
    expect(expoEngineIo.listFolders("file:///doc/none")).toEqual([]);
  });

  it("lists only the files directly in a folder", () => {
    mockDirs.set("file:///doc/quran/engine", ["v1/", "notes.txt", "download.part"]);
    expect(expoEngineIo.listFiles("file:///doc/quran/engine")).toEqual([
      "notes.txt",
      "download.part",
    ]);
    expect(expoEngineIo.listFiles("file:///doc/none")).toEqual([]);
  });

  it("reads a file size the native side reports as a BigInt", () => {
    mockFiles.set(DEST, BigInt(43_000_000));
    expect(expoEngineIo.size(DEST)).toBe(43_000_000);
    expect(expoEngineIo.size("file:///cache/none")).toBe(0);
  });

  it("forwards native bytes when the transfer has no known total", async () => {
    const resumeAsync = jest.fn().mockResolvedValue(null);
    mockTask.fromSavable.mockImplementation((_state, options: DownloadTaskOptions) => {
      options.onProgress?.({ bytesWritten: 5, totalBytes: -1 });
      return { resumeAsync, savable: () => ({}) };
    });
    const onProgress = jest.fn();
    const download = expoEngineIo.download({
      url: "https://x/p.zip",
      dest: DEST,
      resumeState: "{}",
      onProgress,
    });

    await download.done;

    expect(onProgress).toHaveBeenCalledWith(null, 5);
  });

  it("starts a stale resume over, from an empty file", async () => {
    mockFiles.set(DEST, BigInt(10));
    mockTask.fromSavable.mockImplementation(() => {
      throw new Error("stale");
    });
    mockTask.downloadAsync.mockResolvedValue({});
    expect(await start("{}").done).toBeNull();
    expect(mockTask.created).toEqual([DEST]);
    expect(mockFiles.has(DEST)).toBe(false);
  });

  it("keeps the partial file when a resume fails after a pause", async () => {
    mockFiles.set(DEST, BigInt(10));
    let fail: (error: Error) => void = () => undefined;
    mockTask.fromSavable.mockImplementation(() => ({
      resumeAsync: () => new Promise((_ok, reject) => (fail = reject)),
      pause: jest.fn(),
    }));
    const download = start('{"resumeData":"r"}');
    download.pause();
    fail(new Error("cancelled"));
    expect(await download.done).toBe('{"resumeData":"r"}');
    expect(mockTask.created).toEqual([]);
    expect(mockFiles.has(DEST)).toBe(true);
  });

  it("hands back the state to resume from when paused", async () => {
    mockTask.downloadAsync.mockResolvedValue(null);
    expect(JSON.parse((await start(null).done)!)).toMatchObject({ resumeData: "r" });
  });
});
