import { DownloadStatus, MushafVersion } from "@/enums/quran";

// iOS reports download byte counts as BigInt; the progress bar must still move.

const MANIFEST_SIZE_BYTES = 2_000;
const mockUpdateDark = jest.fn();
let mockProgressEvents: { bytesWritten: bigint; totalBytes: bigint }[] = [];

jest.mock("expo-file-system", () => ({
  File: class {
    uri: string;
    exists = false;
    constructor(dir: string, name: string) {
      this.uri = `${dir}/${name}`;
    }
    delete(): void {}
  },
  Directory: class {
    exists = false;
    create(): void {}
  },
  Paths: { document: "/doc", cache: "/cache" },
  DownloadTask: class {
    private options: { onProgress: (p: unknown) => void };
    constructor(_url: string, _file: unknown, options: { onProgress: (p: unknown) => void }) {
      this.options = options;
    }
    downloadAsync = async (): Promise<null> => {
      mockProgressEvents.forEach((event) => this.options.onProgress(event));
      return null;
    };
    savable = (): object => ({});
  },
}));

jest.mock("react-native-zip-archive", () => ({ unzip: jest.fn() }));
jest.mock("expo-sqlite", () => ({ openDatabaseAsync: jest.fn() }));
jest.mock("@/services/quran-content-db", () => ({ QuranContentDB: {} }));
jest.mock("@/services/quran-download-plan", () => ({ planEditionDownload: jest.fn() }));
jest.mock("@/services/quran-download-stats", () => ({ trackDownload: jest.fn() }));
jest.mock("@/utils/userAgent", () => ({ getUserAgent: () => "test" }));
jest.mock("@/utils/writeFileSync", () => ({ writeFileSync: jest.fn() }));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: {
    getVersionInfo: async () => ({}),
    getImagesUrl: async () => "https://cdn.test/dark.zip",
    getImagesSizeBytes: () => MANIFEST_SIZE_BYTES,
  },
}));
jest.mock("@/stores/quran", () => ({
  useQuranStore: { getState: () => ({ updateDarkDownloadState: mockUpdateDark }) },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { QuranDownload } = require("@/services/quran-download");

const reportedPercents = (): number[] =>
  mockUpdateDark.mock.calls
    .map(([, update]) => update.progress?.percent)
    .filter((percent): percent is number => typeof percent === "number");

const reportedStatuses = (): string[] =>
  mockUpdateDark.mock.calls.map(([, update]) => update.status).filter(Boolean);

describe("dark bundle progress from BigInt byte counts", () => {
  beforeEach(() => {
    mockUpdateDark.mockClear();
  });

  test("moves the percent as BigInt bytes arrive", async () => {
    mockProgressEvents = [
      { bytesWritten: BigInt(250), totalBytes: BigInt(1_000) },
      { bytesWritten: BigInt(500), totalBytes: BigInt(1_000) },
    ];

    await QuranDownload.startDark(MushafVersion.V4);

    expect(reportedPercents()).toEqual([0, 25, 50]);
    expect(reportedStatuses()).not.toContain(DownloadStatus.ERROR);
  });

  test("falls back to the manifest size when the BigInt total is -1", async () => {
    mockProgressEvents = [{ bytesWritten: BigInt(500), totalBytes: BigInt(-1) }];

    await QuranDownload.startDark(MushafVersion.V4);

    expect(reportedPercents()).toEqual([0, 25]);
    expect(reportedStatuses()).not.toContain(DownloadStatus.ERROR);
  });
});
