import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { later } from "@/test-helpers/promises";
import type { QuranRecitation } from "@/types/quran-audio";

// In-memory expo-file-system whose file move is held by the test.
const mockFs: { files: Set<string>; move: Promise<void> | null; steps: string[] } = {
  files: new Set(),
  move: null,
  steps: [],
};

jest.mock("expo-file-system", () => {
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/");
    }
    get exists() {
      return true;
    }
    create() {}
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
  class DownloadTask {
    file: File;
    constructor(_url: string, file: File) {
      this.file = file;
    }
    async downloadAsync() {
      mockFs.files.add(this.file.uri);
      return { uri: this.file.uri };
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

describe("downloadSurahFile", () => {
  beforeEach(() => {
    mockFs.files = new Set();
    mockFs.steps = [];
  });

  it("ends the transfer, with no task left to pause, before the file is moved", async () => {
    const move = later<void>();
    mockFs.move = move.promise;
    let pausable: boolean | undefined;
    const done = quranAudioDownload.downloadSurahFile(
      REC,
      4,
      "https://cdn",
      null,
      undefined,
      () => {
        mockFs.steps.push("transferEnd");
        pausable = quranAudioDownload.pauseSurahDownload(REC.id, 4);
      }
    );
    move.release();

    expect(await done).toEqual({ done: true, resume: null });
    expect(mockFs.steps).toEqual(["transferEnd", "move"]);
    expect(pausable).toBe(false);
  });
});
