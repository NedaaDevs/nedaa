import { MushafVersion, OrnamentCategory } from "@/enums/quran";

// The page holder's style is recorded once its files are on the phone; the
// surah frame and the ayah marker record theirs as soon as the pack is known.

const mockPack = { styleId: "gold", url: "https://cdn.test/p.zip", version: "1" };

const mockSetResolved = jest.fn();
const mockForgetResolved = jest.fn();
const mockSetMeta = jest.fn();
const mockDisk = { fails: false, onDisk: false, installed: "{}" };

jest.mock("expo-file-system", () => ({
  File: class {
    uri: string;
    constructor(dir: string | { uri: string }, name: string) {
      this.uri = `${typeof dir === "string" ? dir : dir.uri}/${name}`;
    }
    get exists(): boolean {
      return mockDisk.onDisk;
    }
    textSync(): string {
      return mockDisk.installed;
    }
    delete(): void {}
    create(): void {}
  },
  Directory: class {
    exists = true;
    uri: string;
    constructor(_root: string, path: string) {
      this.uri = `/doc/${path}`;
    }
    create(): void {}
  },
  Paths: { document: "/doc", cache: "/cache" },
  DownloadTask: class {
    downloadAsync = async (): Promise<object> => {
      if (mockDisk.fails) throw new Error("offline");
      return {};
    };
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
    getOrnamentPack: async () => mockPack,
  },
}));
jest.mock("@/stores/quran", () => ({
  useQuranStore: {
    getState: () => ({
      ornamentStyle: {},
      setOrnamentResolved: mockSetResolved,
      forgetOrnamentResolved: mockForgetResolved,
      setOrnamentMeta: mockSetMeta,
    }),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { QuranDownload } = require("@/services/quran-download");

const install = () => QuranDownload.ensureOrnamentsInstalled(MushafVersion.V4);
const recorded = (category: OrnamentCategory) =>
  expect(mockSetResolved).toHaveBeenCalledWith(category, MushafVersion.V4, mockPack.styleId);
const unrecorded = (category: OrnamentCategory) =>
  expect(mockSetResolved).not.toHaveBeenCalledWith(category, expect.anything(), expect.anything());

// Every pack's files and its installed version, as the "have it" check sees.
const allOnDisk = () => {
  mockDisk.onDisk = true;
  mockDisk.installed = JSON.stringify(
    Object.fromEntries(
      Object.values(OrnamentCategory).map((category) => [`ornament_${category}`, mockPack.version])
    )
  );
};

describe("an edition's ornament style", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDisk.fails = false;
    mockDisk.onDisk = false;
    mockDisk.installed = "{}";
  });

  describe("when the pack never arrives", () => {
    beforeEach(() => {
      mockDisk.fails = true;
    });

    it("leaves the page holder unrecorded", async () => {
      await install();
      unrecorded(OrnamentCategory.PAGE_HOLDER);
    });

    it("records the surah frame and the ayah marker, measures untouched", async () => {
      await install();
      recorded(OrnamentCategory.SURAH_FRAME);
      recorded(OrnamentCategory.AYAH_MARKER);
      expect(mockSetMeta).not.toHaveBeenCalled();
    });

    it("forgets a page holder record whose files are gone, and only that one", async () => {
      await install();
      expect(mockForgetResolved).toHaveBeenCalledTimes(1);
      expect(mockForgetResolved).toHaveBeenCalledWith(
        OrnamentCategory.PAGE_HOLDER,
        MushafVersion.V4
      );
    });
  });

  it("records every category once the pack is downloaded", async () => {
    await install();
    Object.values(OrnamentCategory).forEach(recorded);
  });

  it("records every category when its files are already on the phone", async () => {
    allOnDisk();
    await install();
    Object.values(OrnamentCategory).forEach(recorded);
    expect(mockForgetResolved).not.toHaveBeenCalled();
  });
});
