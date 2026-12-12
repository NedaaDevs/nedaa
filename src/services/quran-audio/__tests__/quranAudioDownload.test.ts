import type { DownloadPauseState } from "expo-file-system";

import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { later } from "@/test-helpers/promises";
import type { QuranRecitation } from "@/types/quran-audio";

type MockProgress = { bytesWritten: bigint; totalBytes: bigint };
type MockTaskOptions = {
  allowsCellularAccess?: boolean;
  onProgress?: (event: MockProgress) => void;
};

// In-memory expo-file-system whose file move is held by the test.
// The options each task is built with are kept for the test to read.
const mockFs: {
  files: Set<string>;
  move: Promise<void> | null;
  steps: string[];
  options: MockTaskOptions[];
  // Set when the transfer ends paused or failed; the resume data pause yields.
  end: "paused" | "failed" | null;
  pauseData: string | undefined;
  // Set when a saved resume state is refused, or the folder can't be made.
  resumeRefused: boolean;
  dirFails: boolean;
} = {
  files: new Set(),
  move: null,
  steps: [],
  options: [],
  end: null,
  pauseData: undefined,
  resumeRefused: false,
  dirFails: false,
};
const resetFs = () => {
  mockFs.files = new Set();
  mockFs.move = null;
  mockFs.steps = [];
  mockFs.options = [];
  mockFs.end = null;
  mockFs.pauseData = undefined;
  mockFs.resumeRefused = false;
  mockFs.dirFails = false;
};

jest.mock("expo-file-system", () => {
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/");
    }
    get exists() {
      return !mockFs.dirFails;
    }
    create() {
      throw new Error("no space");
    }
  }
  class File {
    uri: string;
    constructor(directory: { uri: string }, name: string) {
      this.uri = `${directory.uri}/${name}`;
    }
    get exists() {
      return mockFs.files.has(this.uri);
    }
    delete() {
      mockFs.files.delete(this.uri);
    }
    async move(destination: File) {
      mockFs.steps.push("move");
      await mockFs.move;
      mockFs.files.add(destination.uri);
      mockFs.files.delete(this.uri);
    }
  }
  // Like the real task: a saved state needs resume data, and so does a resume.
  class DownloadTask {
    file: File;
    paused = false;
    resumeData: string | undefined;
    constructor(_url: string, file: File, options: MockTaskOptions) {
      this.file = file;
      mockFs.options.push(options);
    }
    static fromSavable(state: { fileUri: string; resumeData?: string }, options: MockTaskOptions) {
      if (!state.resumeData) throw new Error("no resume data");
      const task = new DownloadTask("", { uri: state.fileUri } as File, options);
      task.resumeData = state.resumeData;
      return task;
    }
    async downloadAsync() {
      if (mockFs.end === "paused") {
        this.paused = true;
        return null;
      }
      if (mockFs.end === "failed") throw new Error("offline");
      mockFs.files.add(this.file.uri);
      return { uri: this.file.uri };
    }
    // Like the real task, only a paused one can be saved.
    savable() {
      if (!this.paused) throw new Error("not paused");
      return { url: "", fileUri: this.file.uri, resumeData: mockFs.pauseData };
    }
    async resumeAsync() {
      if (!this.resumeData || mockFs.resumeRefused) throw new Error("stale");
      return this.downloadAsync();
    }
    async pauseAsync() {}
  }
  return { File, Directory, DownloadTask, Paths: { document: "/doc" } };
});
jest.mock("react-native-zip-archive", () => ({ unzip: jest.fn() }));
jest.mock("@/utils/userAgent", () => ({ getUserAgent: () => "test" }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const REC = {
  id: "minshawi-murattal",
  basePath: "minshawi/murattal",
  fileFormat: "mp3",
} as QuranRecitation;

beforeEach(resetFs);

const CELLULAR_ALLOWED = { allowsCellularAccess: true };

describe("downloadSurahFile", () => {
  it("ends the transfer, with no task left to pause, before the file is moved", async () => {
    const move = later<void>();
    mockFs.move = move.promise;
    let pausable: boolean | undefined;
    const done = quranAudioDownload.downloadSurahFile(REC, 4, "https://cdn", {
      ...CELLULAR_ALLOWED,
      onTransferEnd: () => {
        mockFs.steps.push("transferEnd");
        pausable = quranAudioDownload.pauseSurahDownload(REC.id, 4);
      },
    });
    move.release();

    expect(await done).toEqual({ done: true, resume: null });
    expect(mockFs.steps).toEqual(["transferEnd", "move"]);
    expect(pausable).toBe(false);
  });
});

describe("a transfer's use of mobile data", () => {
  const RESUME = {
    url: "https://cdn/4.mp3",
    fileUri: "/doc/4.part",
    resumeData: "saved",
  } as DownloadPauseState;

  it.each([
    ["a new", null],
    ["a resumed", RESUME],
  ])("follows the rule it is given for %s transfer", async (_kind, resume) => {
    for (const allowsCellularAccess of [true, false]) {
      await quranAudioDownload.downloadSurahFile(REC, 4, "https://cdn", {
        allowsCellularAccess,
        resume,
      });
      mockFs.files = new Set();
    }

    expect(mockFs.options.map((o) => o.allowsCellularAccess)).toEqual([true, false]);
  });
});

describe("a transfer that ends without new resume data", () => {
  const EARLIER = {
    url: "https://cdn/4.mp3",
    fileUri: "/doc/4.part",
    resumeData: "earlier",
  } as DownloadPauseState;
  const download = (resume: DownloadPauseState | null) =>
    quranAudioDownload.downloadSurahFile(REC, 4, "https://cdn", { ...CELLULAR_ALLOWED, resume });

  it("keeps the earlier resume point when the task restored from it pauses", async () => {
    mockFs.end = "paused";

    expect(await download(EARLIER)).toEqual({ done: false, resume: EARLIER });
  });

  it("keeps the earlier resume point when it fails before any transfer", async () => {
    mockFs.dirFails = true;

    expect(await download(EARLIER)).toEqual({ done: false, resume: EARLIER, failed: true });
  });

  // The whole file has arrived, so the earlier point describes none of it.
  it("drops the earlier resume point once the transfer completes", async () => {
    const move = later<void>();
    mockFs.move = move.promise;
    const result = download(EARLIER);
    move.fail(new Error("disk full"));

    expect(await result).toEqual({ done: false, resume: null, failed: true });
  });

  // A refused resume deletes the partial and starts afresh; the earlier
  // point no longer matches any file.
  it.each(["paused", "failed"] as const)(
    "drops the earlier resume point once it is refused and the fresh task %s",
    async (end) => {
      mockFs.resumeRefused = true;
      mockFs.end = end;

      expect((await download(EARLIER)).resume).toBeNull();
    }
  );

  it("has no resume point when it had none before", async () => {
    mockFs.end = "paused";

    expect(await download(null)).toEqual({ done: false, resume: null });
  });

  it("takes the new resume point when the pause yields one", async () => {
    mockFs.end = "paused";
    mockFs.pauseData = "newer";

    expect(await download(EARLIER)).toEqual({
      done: false,
      resume: expect.objectContaining({ resumeData: "newer" }),
    });
  });
});

describe("a transfer's progress", () => {
  it("reports iOS BigInt byte counts as a moving fraction", async () => {
    const onProgress = jest.fn();
    await quranAudioDownload.downloadSurahFile(REC, 5, "https://cdn", {
      ...CELLULAR_ALLOWED,
      onProgress,
    });
    const report = mockFs.options[0].onProgress;

    report?.({ bytesWritten: BigInt(250), totalBytes: BigInt(1_000) });
    report?.({ bytesWritten: BigInt(500), totalBytes: BigInt(1_000) });
    report?.({ bytesWritten: BigInt(500), totalBytes: BigInt(-1) });

    expect(onProgress.mock.calls).toEqual([[0.25], [0.5], [0]]);
  });
});
