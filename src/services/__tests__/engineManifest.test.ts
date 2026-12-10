jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: jest.fn() },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// eslint-disable-next-line import/first -- imports follow the hoisted mocks
import { getEngineSource, parseEngineData } from "@/services/quran-engine/engineManifest";
// eslint-disable-next-line import/first
import { QuranManifestService } from "@/services/quran-manifest";

const SHA = "a".repeat(64);
const ENGINE = {
  dataVersion: "v0.7.0",
  pages: {
    url: "engine/v0.7.0/engine-pages-v0.7.0.zip",
    bytes: 40_000_000,
    sha256: SHA,
    files: [
      { name: "001.qvp", bytes: 37486, sha256: SHA },
      { name: "atlas.json", bytes: 32368, sha256: SHA },
    ],
  },
};

const fetchManifest = jest.mocked(QuranManifestService.fetchManifest);
const realFetch = global.fetch;

beforeEach(() => {
  fetchManifest.mockReset();
  delete process.env.EXPO_PUBLIC_QURAN_ENGINE_URL;
  global.fetch = realFetch;
});

describe("parseEngineData", () => {
  it("accepts a well-formed engine block", () => {
    expect(parseEngineData(ENGINE)).toEqual(ENGINE);
  });

  it("accepts an empty file in the zip", () => {
    const empty = { name: "empty.json", bytes: 0, sha256: SHA };
    const raw = { ...ENGINE, pages: { ...ENGINE.pages, files: [empty] } };
    expect(parseEngineData(raw)).toEqual(raw);
  });

  it.each([
    ["no block", undefined],
    ["no version", { ...ENGINE, dataVersion: "" }],
    ["no pages zip", { dataVersion: "v0.7.0" }],
    ["a short digest", { ...ENGINE, pages: { ...ENGINE.pages, sha256: "abc" } }],
    ["no file list", { ...ENGINE, pages: { ...ENGINE.pages, files: "x" } }],
    ["an empty file list", { ...ENGINE, pages: { ...ENGINE.pages, files: [] } }],
    [
      "a file outside the install folder",
      { ...ENGINE, pages: { ...ENGINE.pages, files: [{ name: "../x", bytes: 1, sha256: SHA }] } },
    ],
    [
      "an absolute file name",
      { ...ENGINE, pages: { ...ENGINE.pages, files: [{ name: "/x", bytes: 1, sha256: SHA }] } },
    ],
    ["a version that climbs out of the data folder", { ...ENGINE, dataVersion: "../.." }],
    ["a version with a folder in it", { ...ENGINE, dataVersion: "v1/x" }],
    ["a version that names the data folder itself", { ...ENGINE, dataVersion: "." }],
    ["a fractional zip size", { ...ENGINE, pages: { ...ENGINE.pages, bytes: 1.5 } }],
    ["an endless zip size", { ...ENGINE, pages: { ...ENGINE.pages, bytes: Infinity } }],
    [
      "a negative file size",
      { ...ENGINE, pages: { ...ENGINE.pages, files: [{ name: "x", bytes: -1, sha256: SHA }] } },
    ],
    [
      "a file size that is not a number",
      { ...ENGINE, pages: { ...ENGINE.pages, files: [{ name: "x", bytes: NaN, sha256: SHA }] } },
    ],
  ])("refuses %s", (_label, raw) => {
    expect(parseEngineData(raw)).toBeNull();
  });
});

describe("getEngineSource", () => {
  it("is null while the server manifest has no engine block", async () => {
    fetchManifest.mockResolvedValue({ baseUrl: "https://cdn.example/quran" } as never);
    expect(await getEngineSource()).toBeNull();
  });

  it("is null when the manifest cannot be fetched", async () => {
    fetchManifest.mockResolvedValue(null);
    expect(await getEngineSource()).toBeNull();
  });

  it("resolves the zip against the manifest base", async () => {
    fetchManifest.mockResolvedValue({
      baseUrl: "https://cdn.example/quran/",
      engine: ENGINE,
    } as never);
    const source = await getEngineSource();
    expect(source?.data.dataVersion).toBe("v0.7.0");
    expect(source?.zipUrl(source.data.pages)).toBe(
      "https://cdn.example/quran/engine/v0.7.0/engine-pages-v0.7.0.zip"
    );
  });

  it("reads a local engine block in developer builds, beside its zips", async () => {
    process.env.EXPO_PUBLIC_QURAN_ENGINE_URL = "http://localhost:8790/engine.json";
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...ENGINE, pages: { ...ENGINE.pages, url: "engine-pages.zip" } }),
    }) as never;
    const source = await getEngineSource();
    expect(fetchManifest).not.toHaveBeenCalled();
    expect(source?.zipUrl(source.data.pages)).toBe("http://localhost:8790/engine-pages.zip");
  });
});
