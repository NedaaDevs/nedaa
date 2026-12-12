import atlasJson from "@/utils/__tests__/fixtures/engine/atlas.json";

const mockFiles = new Map<string, string>();
// A file whose read throws, as one removed while it is read.
const THROWS = "mock-read-throws";
let mockAtlasUri = "";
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
