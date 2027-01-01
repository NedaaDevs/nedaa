import { EngineMushaf } from "@/enums/quranReader";
import atlas1405Json from "@/utils/__tests__/fixtures/engine/atlas-1405.json";
import atlasJson from "@/utils/__tests__/fixtures/engine/atlas.json";

const mockFiles = new Map<string, string>();
// A file whose read throws, as one removed while it is read.
const THROWS = "mock-read-throws";
let mockAtlasUri = "";
let mockShown: EngineMushaf = EngineMushaf.MADINAH_1441;
jest.mock("@/services/quran-engine/shownMushaf", () => ({ getShownMushaf: () => mockShown }));
const mockWarn = jest.fn();
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: { atlasJsonUri: () => mockAtlasUri },
}));
jest.mock("@/services/quran-engine/engineIo", () => ({
  expoEngineIo: {
    readText: (uri: string) => {
      if (mockFiles.get(uri) === THROWS) throw new Error("read failed");
      return mockFiles.get(uri) ?? null;
    },
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: mockWarn }) },
}));

type AtlasModule = typeof import("@/services/quran-engine/engineAtlas");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const load = () => require("@/services/quran-engine/engineAtlas") as AtlasModule;

beforeEach(() => {
  jest.resetModules();
  mockFiles.clear();
  mockWarn.mockClear();
  mockShown = EngineMushaf.MADINAH_1441;
});

describe("getEnginePageIndex", () => {
  it("has no index before the data is installed", () => {
    mockAtlasUri = "";
    expect(load().getEnginePageIndex()).toBeNull();
  });

  it("reads the installed atlas", () => {
    mockAtlasUri = "file:///v1/atlas.json";
    mockFiles.set(mockAtlasUri, JSON.stringify(atlasJson));
    expect(load().getEnginePageIndex()?.pageOf(2, 255)).toBe(42);
  });

  it("reads each print's own atlas, and names the print it is of", () => {
    const atlasOf = {
      [EngineMushaf.MADINAH_1441]: atlasJson,
      [EngineMushaf.MADINAH_1405]: atlas1405Json,
    } satisfies Record<EngineMushaf, unknown>;
    const prints = Object.values(EngineMushaf).map((mushaf) => ({
      mushaf,
      atlas: atlasOf[mushaf],
    }));
    const { getEnginePageIndex } = load();
    const opensPage586 = prints.map(({ mushaf, atlas }) => {
      mockShown = mushaf;
      mockAtlasUri = `file:///${mushaf}/atlas.json`;
      mockFiles.set(mockAtlasUri, JSON.stringify(atlas));
      expect(getEnginePageIndex()?.mushaf).toBe(mushaf);
      return JSON.stringify(getEnginePageIndex()?.firstAyahOn(586));
    });
    expect(new Set(opensPage586).size).toBe(prints.length);
  });

  it.each([
    ["is not JSON", "{"],
    ["runs past the Mushaf", JSON.stringify({ ...atlasJson, pages: [[1, "1:1", "999:1", 0]] })],
    ["cannot be read", THROWS],
  ])("logs and has no index when the atlas %s", (_case, text) => {
    mockAtlasUri = "file:///v1/atlas.json";
    mockFiles.set(mockAtlasUri, text);
    expect(load().getEnginePageIndex()).toBeNull();
    expect(mockWarn).toHaveBeenCalled();
  });
});

describe("surahForPage", () => {
  it.each([
    [1, 1],
    [3, 2],
    [50, 3],
    [293, 17],
    [604, 112],
  ])("names the surah of the first ayah on page %i: %i", (page, surah) => {
    mockAtlasUri = "file:///v1/atlas.json";
    mockFiles.set(mockAtlasUri, JSON.stringify(atlasJson));
    expect(load().surahForPage(page)).toBe(surah);
  });

  it("names Al-Fatiha for any page until the data is installed", () => {
    mockAtlasUri = "";
    expect(load().surahForPage(293)).toBe(1);
  });
});
