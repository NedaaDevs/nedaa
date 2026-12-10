import { expoEngineIo } from "@/services/quran-engine/engineIo";

// expo-file-system as the download path uses it: files by URI, and a task
// whose resume and download the test scripts.
const mockFiles = new Map<string, bigint>();
const mockTask = {
  fromSavable: jest.fn(),
  resumeAsync: jest.fn(),
  downloadAsync: jest.fn(),
  created: [] as string[],
};
jest.mock("expo-file-system", () => {
  class MockFile {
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
    delete() {
      mockFiles.delete(this.uri);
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
    Directory: MockFile,
    DownloadTask: MockDownloadTask,
    Paths: { document: { uri: "file:///doc/" }, cache: { uri: "file:///cache/" } },
  };
});
jest.mock("react-native-zip-archive", () => ({ unzip: jest.fn() }));
jest.mock("@/utils/userAgent", () => ({ getUserAgent: () => "test" }));

const DEST = "file:///cache/engine-pages-v1.zip";
const start = (resumeState: string | null) =>
  expoEngineIo.download({ url: "https://x/p.zip", dest: DEST, resumeState, onProgress: jest.fn() });

beforeEach(() => {
  mockFiles.clear();
  mockTask.created = [];
  jest.clearAllMocks();
});

describe("expoEngineIo", () => {
  it("reads a file size the native side reports as a BigInt", () => {
    mockFiles.set(DEST, BigInt(43_000_000));
    expect(expoEngineIo.size(DEST)).toBe(43_000_000);
    expect(expoEngineIo.size("file:///cache/none")).toBe(0);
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
