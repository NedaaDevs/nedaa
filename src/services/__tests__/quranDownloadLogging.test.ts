import { File } from "expo-file-system";
import { Platform } from "react-native";
import { unzip } from "react-native-zip-archive";

import { LOG_EVENT } from "@/constants/LogEvents";
import { PlatformType } from "@/enums/app";
import { DownloadStatus, MushafVersion } from "@/enums/quran";
import { QuranDownloadAsset, QuranDownloadKind, QuranDownloadStep } from "@/enums/quranLogging";
import { QuranContentDB } from "@/services/quran-content-db";
import { QuranDownload } from "@/services/quran-download";
import { QuranManifestService } from "@/services/quran-manifest";
import { AppLogger } from "@/utils/appLogger";
import { logQuranDownload } from "@/utils/quranLogging";
import { writeFileSync } from "@/utils/writeFileSync";

const mockFiles = new Map<string, string>();
const mockFetchZip = jest.fn();
const mockResumeZip = jest.fn();
const mockMove = jest.fn();
const mockDelete = jest.fn();
const mockCloseBounds = jest.fn();
const mockUpdate = jest.fn();
const mockPause = jest.fn();
const mockOffset = 120;
const mockImageUrl = "https://cdn.test/images.zip";
const mockMetaUrl = "https://cdn.test/meta.zip";
const mockContentUrl = "https://cdn.test/content.zip";

jest.mock("expo-file-system", () => {
  const uriOf = (dir: string | { uri: string }, name = "") =>
    (typeof dir === "string" ? dir : dir.uri) + (name ? `/${name}` : "");
  class File {
    uri: string;
    constructor(dir: string | { uri: string }, name?: string) {
      this.uri = uriOf(dir, name);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get size() {
      return mockFiles.get(this.uri)?.length ?? 0;
    }
    create = () => mockFiles.set(this.uri, "");
    delete = () => {
      mockDelete(this.uri);
      mockFiles.delete(this.uri);
    };
    textSync = () => mockFiles.get(this.uri);
    move = async (target: File) => {
      mockMove(this.uri, target.uri);
      const text = mockFiles.get(this.uri);
      if (text !== undefined) mockFiles.set(target.uri, text);
      mockFiles.delete(this.uri);
    };
  }
  class Directory {
    uri: string;
    constructor(dir: string | { uri: string }, name?: string) {
      this.uri = uriOf(dir, name);
    }
    get exists() {
      return [...mockFiles.keys()].some((uri) => uri.startsWith(`${this.uri}/`));
    }
    create = () => undefined;
    list = () => [];
    delete = () => {
      mockDelete(this.uri);
      for (const uri of mockFiles.keys()) if (uri.startsWith(`${this.uri}/`)) mockFiles.delete(uri);
    };
  }
  class DownloadTask {
    private url: string;
    private file: File;
    private options: { onProgress?: (event: unknown) => void };
    constructor(url: string, file: File, options: DownloadTask["options"]) {
      this.url = url;
      this.file = file;
      this.options = options;
    }
    static fromSavable(state: { url: string; fileUri: string }, options: DownloadTask["options"]) {
      return new DownloadTask(state.url, new File(state.fileUri), options);
    }
    savable = () => ({ url: this.url, fileUri: this.file.uri });
    pause = () => mockPause();
    downloadAsync = async () => {
      this.options.onProgress?.({ bytesWritten: mockOffset, totalBytes: 400 });
      const result = await mockFetchZip(this.url);
      if (result) mockFiles.set(this.file.uri, "zip");
      return result ? this.file : null;
    };
    resumeAsync = async () => {
      const result = await mockResumeZip(this.url);
      if (result) mockFiles.set(this.file.uri, "zip");
      return result ? this.file : null;
    };
  }
  return {
    File,
    Directory,
    DownloadTask,
    Paths: { document: "file:///doc", cache: "file:///cache" },
  };
});

jest.mock("react-native-zip-archive", () => ({ unzip: jest.fn() }));
jest.mock("expo-sqlite", () => ({
  defaultDatabaseDirectory: "/db",
  openDatabaseAsync: async () => ({ getFirstAsync: async () => 1 }),
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: {
    getVersionInfo: jest.fn(),
    getImagesUrl: () => mockImageUrl,
    getMetaUrl: () => mockMetaUrl,
    getImagesSizeBytes: () => 400,
    getMetaSizeBytes: () => 200,
    getOrnamentPack: jest.fn(),
    getContent: jest.fn(),
  },
}));
jest.mock("@/services/quran-download-stats", () => ({ trackDownload: jest.fn() }));
jest.mock("@/utils/userAgent", () => ({ getUserAgent: () => "test" }));
jest.mock("@/stores/quran", () => ({
  useQuranStore: {
    getState: () => ({
      updateDownloadState: mockUpdate,
      updateDarkDownloadState: mockUpdate,
      ornamentStyle: {},
      setOrnamentResolved: jest.fn(),
    }),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: jest.fn(),
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));
jest.mock("@/utils/writeFileSync", () => ({ writeFileSync: jest.fn() }));

const edition = MushafVersion.V4;
const failure = new Error("server returned HTTP 503");
const manifestEdition = {
  id: edition,
  images: { version: "v2.3.4" },
  meta: { version: "v1.2.3", requiresImages: "v2.3.4" },
} as Awaited<ReturnType<typeof QuranManifestService.getVersionInfo>>;

beforeEach(() => {
  jest.resetAllMocks();
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  mockFiles.clear();
  mockFetchZip.mockResolvedValue(true);
  jest.mocked(unzip).mockImplementation(async (_zip, dir) => {
    mockFiles.set(`${dir}/quran.db`, "database");
    mockFiles.set(`${dir}/bounds.db`, "bounds");
    return dir;
  });
  jest.mocked(QuranManifestService.getVersionInfo).mockResolvedValue(manifestEdition);
  jest.mocked(QuranManifestService.getContent).mockResolvedValue({
    url: mockContentUrl,
    content: { version: "v3.4.5", bytes: 400, schema: 1, url: mockContentUrl, sha256: "" },
  });
  jest.spyOn(QuranContentDB, "closeBoundsDb").mockImplementation(mockCloseBounds);
  mockCloseBounds.mockResolvedValue(true);
  jest.mocked(AppLogger.event).mockImplementation(() => {
    throw new Error("log unavailable");
  });
  jest.mocked(writeFileSync).mockImplementation((file, content) => {
    if (file instanceof File) mockFiles.set(file.uri, String(content));
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

const expectFailure = (step: QuranDownloadStep, fields: object) =>
  expect(AppLogger.event).toHaveBeenCalledWith(
    LOG_EVENT.QURAN_DOWNLOAD_FAILED,
    expect.objectContaining({ step, ...fields }),
    expect.anything()
  );

describe("edition download diagnostics", () => {
  it.each([
    QuranDownloadStep.SOURCE,
    QuranDownloadStep.DOWNLOAD,
    QuranDownloadStep.UNZIP,
    QuranDownloadStep.MOVE,
    QuranDownloadStep.CLEANUP,
  ])("logs %s failure with the existing ERROR result", async (step) => {
    const asset =
      step === QuranDownloadStep.SOURCE
        ? QuranDownloadAsset.SOURCE
        : step === QuranDownloadStep.MOVE
          ? QuranDownloadAsset.META
          : QuranDownloadAsset.IMAGES;
    if (step === QuranDownloadStep.SOURCE)
      jest.mocked(QuranManifestService.getVersionInfo).mockRejectedValueOnce(failure);
    if (step === QuranDownloadStep.DOWNLOAD) mockFetchZip.mockRejectedValueOnce(failure);
    if (step === QuranDownloadStep.UNZIP) jest.mocked(unzip).mockRejectedValueOnce(failure);
    if (step === QuranDownloadStep.MOVE)
      mockMove.mockImplementationOnce(() => {
        throw failure;
      });
    if (step === QuranDownloadStep.CLEANUP)
      mockDelete.mockImplementationOnce(() => {
        throw failure;
      });

    await QuranDownload.start(edition);
    expect(mockUpdate).toHaveBeenLastCalledWith(edition, { status: DownloadStatus.ERROR });
    expectFailure(step, { kind: edition, asset, status: 503 });
  });

  it("reports unreadable resume and installed state while continuing the download", async () => {
    mockFiles.set(`file:///doc/quran-${edition}-resume.json`, "invalid");
    mockFiles.set(`file:///doc/quran-${edition}-installed.json`, "invalid");
    await QuranDownload.start(edition);
    expect(mockUpdate).toHaveBeenLastCalledWith(edition, { status: DownloadStatus.COMPLETE });
    expectFailure(QuranDownloadStep.READ_RESUME, { kind: edition });
    expectFailure(QuranDownloadStep.READ_INSTALLED, { kind: edition });
  });

  it("reports failed installed-state writes without interrupting completion", async () => {
    jest.mocked(writeFileSync).mockImplementationOnce(() => {
      throw failure;
    });
    await QuranDownload.start(edition);
    expect(mockUpdate).toHaveBeenLastCalledWith(edition, { status: DownloadStatus.COMPLETE });
    expectFailure(QuranDownloadStep.WRITE_INSTALLED, { kind: edition });
  });

  it("keeps pause and resume in memory when saving the pause state fails", async () => {
    mockFetchZip.mockResolvedValueOnce(false);
    jest.mocked(writeFileSync).mockImplementationOnce(() => {
      throw failure;
    });
    await QuranDownload.start(edition);
    expect(mockUpdate).toHaveBeenLastCalledWith(edition, { status: DownloadStatus.PAUSED });
    expectFailure(QuranDownloadStep.WRITE_RESUME, { kind: edition });
    mockResumeZip.mockResolvedValueOnce(true);
    await QuranDownload.resume(edition);
    expect(mockResumeZip).toHaveBeenCalledWith(mockImageUrl);
    expect(mockUpdate).toHaveBeenLastCalledWith(edition, { status: DownloadStatus.COMPLETE });
  });

  it("records dark-image failures with the release, progress bytes and HTTP status", async () => {
    mockFetchZip.mockRejectedValueOnce(failure);
    await QuranDownload.startDark(edition);
    expect(mockUpdate).toHaveBeenLastCalledWith(edition, { status: DownloadStatus.ERROR });
    expectFailure(QuranDownloadStep.DOWNLOAD, {
      kind: edition,
      asset: QuranDownloadAsset.DARK,
      major: 2,
      minor: 3,
      patch: 4,
      status: 503,
      bytes: mockOffset,
      expected_bytes: 400,
    });
  });

  it("records a real pause and a resumed transfer, then falls back after stale resume state", async () => {
    let finish: (result: boolean) => void = () => undefined;
    mockFetchZip.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        finish = resolve;
      })
    );
    mockPause.mockImplementationOnce(() => finish(false));

    const loading = QuranDownload.start(edition);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    QuranDownload.pause(edition);
    expect(mockPause).toHaveBeenCalledTimes(1);
    await loading;
    expect(mockUpdate).toHaveBeenLastCalledWith(edition, { status: DownloadStatus.PAUSED });
    expect(AppLogger.event).toHaveBeenCalledWith(
      LOG_EVENT.QURAN_DOWNLOAD_PAUSED,
      expect.objectContaining({
        asset: QuranDownloadAsset.IMAGES,
        step: QuranDownloadStep.DOWNLOAD,
        bytes: mockOffset,
      })
    );

    mockResumeZip.mockRejectedValueOnce(failure);
    await QuranDownload.resume(edition);
    expect(mockResumeZip).toHaveBeenCalledWith(mockImageUrl);
    expect(mockFetchZip.mock.calls).toEqual([[mockImageUrl], [mockImageUrl], [mockMetaUrl]]);
    expect(mockUpdate).toHaveBeenLastCalledWith(edition, { status: DownloadStatus.COMPLETE });
    expect(AppLogger.event).toHaveBeenCalledWith(
      LOG_EVENT.QURAN_DOWNLOAD_RESUMED,
      expect.objectContaining({
        asset: QuranDownloadAsset.IMAGES,
        step: QuranDownloadStep.DOWNLOAD,
      })
    );
    expectFailure(QuranDownloadStep.DOWNLOAD, { asset: QuranDownloadAsset.IMAGES, status: 503 });
  });
});

describe("content DB download diagnostics", () => {
  it.each([
    QuranDownloadStep.DOWNLOAD,
    QuranDownloadStep.UNZIP,
    QuranDownloadStep.VERIFY,
    QuranDownloadStep.MOVE,
    QuranDownloadStep.MARK,
    QuranDownloadStep.CLEANUP,
  ])("logs %s failure and preserves the thrown error", async (step) => {
    const raised = () => {
      throw failure;
    };
    if (step === QuranDownloadStep.DOWNLOAD) mockFetchZip.mockRejectedValueOnce(failure);
    if (step === QuranDownloadStep.UNZIP) jest.mocked(unzip).mockRejectedValueOnce(failure);
    if (step === QuranDownloadStep.VERIFY) jest.mocked(unzip).mockResolvedValueOnce("empty");
    if (step === QuranDownloadStep.MOVE) mockMove.mockImplementationOnce(raised);
    if (step === QuranDownloadStep.MARK) jest.mocked(writeFileSync).mockImplementationOnce(raised);
    if (step === QuranDownloadStep.CLEANUP) mockDelete.mockImplementationOnce(raised);

    const opened = QuranContentDB.openQuranDb();
    if (step === QuranDownloadStep.VERIFY) {
      await expect(opened).rejects.toThrow("[QuranContentDB] content zip missing quran.db");
    } else {
      await expect(opened).rejects.toBe(failure);
    }
    expectFailure(step, {
      asset: QuranDownloadAsset.CONTENT,
      major: 3,
      minor: 4,
      patch: 5,
      expected_bytes: 400,
      status: step === QuranDownloadStep.VERIFY ? 0 : 503,
    });
  });

  it("reports archive bytes during download and completion even if logging throws", async () => {
    await expect(QuranContentDB.openQuranDb()).resolves.toBeDefined();
    expect(QuranContentDB.isContentDbReady()).toBe(true);
    for (const step of [QuranDownloadStep.DOWNLOAD, QuranDownloadStep.COMPLETE]) {
      expect(AppLogger.event).toHaveBeenCalledWith(
        LOG_EVENT.QURAN_DOWNLOAD_PROGRESS,
        expect.objectContaining({
          asset: QuranDownloadAsset.CONTENT,
          step,
          bytes: 3,
          expected_bytes: 400,
        })
      );
    }
  });
});

describe("the error on a download event", () => {
  const args = [
    LOG_EVENT.QURAN_DOWNLOAD_FAILED,
    QuranDownloadKind.ENGINE,
    QuranDownloadAsset.IMAGES,
    QuranDownloadStep.UNZIP,
  ] as const;

  it("goes to the logger, which masks it", () => {
    const error = new Error("unzip failed");
    logQuranDownload(...args, { error });

    expect(AppLogger.event).toHaveBeenCalledWith(args[0], expect.anything(), error);
  });

  it("is left out when the step has none", () => {
    logQuranDownload(...args);

    expect(jest.mocked(AppLogger.event).mock.calls.at(-1)).toHaveLength(2);
  });
});
