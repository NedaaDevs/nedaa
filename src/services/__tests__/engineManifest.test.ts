jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: jest.fn() },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// eslint-disable-next-line import/first -- imports follow the hoisted mocks
import { ENGINE_FORMAT } from "@/constants/QuranEngine";
// eslint-disable-next-line import/first
import { EngineMushaf } from "@/enums/quranReader";
// eslint-disable-next-line import/first
import {
  getEngineSource,
  parseEngineData,
  parseFileList,
} from "@/services/quran-engine/engineManifest";
// eslint-disable-next-line import/first
import { QuranManifestService } from "@/services/quran-manifest";

const SHA = "a".repeat(64);
const PAGES = {
  version: "v0.8.0",
  url: "engine/v0.8.0/pages.zip",
  bytes: 50_536_581,
  sha256: SHA,
  fileList: { url: "engine/v0.8.0/pages.files.json", bytes: 273_226, sha256: SHA },
};
const ORNAMENTS = {
  version: "v0.9.0",
  url: "engine/v0.9.0/ornaments.qvo",
  bytes: 2_612_177,
  sha256: SHA,
};
const PAGES_1405 = {
  ...PAGES,
  version: "v1.1.0",
  url: "engine/v1.1.0/hafs-kfgqpc-1405/pages.zip",
  bytes: 86_919_246,
};
const ENGINE_DATA = {
  pages: { [ENGINE_FORMAT.PAGES]: PAGES },
  ornaments: { [ENGINE_FORMAT.ORNAMENTS]: ORNAMENTS },
};
// What released apps read; its zip holds an ornament file of an older format.
const OLD_ENGINE = { dataVersion: "v0.8.0", pages: { ...PAGES, files: [] } };

const fetchManifest = jest.mocked(QuranManifestService.fetchManifest);
const realFetch = global.fetch;

beforeEach(() => {
  fetchManifest.mockReset();
  delete process.env.EXPO_PUBLIC_QURAN_ENGINE_URL;
  global.fetch = realFetch;
});

describe("parseEngineData", () => {
  it("takes the pages and ornaments of the formats this engine reads", () => {
    const raw = {
      pages: { ...ENGINE_DATA.pages, qvp1: { ...PAGES, version: "v0.1.0" } },
      ornaments: { ...ENGINE_DATA.ornaments, qvo3: { ...ORNAMENTS, version: "v2.0.0" } },
    };
    expect(parseEngineData(raw)).toEqual({ pages: PAGES, pages1405: null, ornaments: ORNAMENTS });
  });

  it("takes the 1405 print's pages from beside the 1441 print's", () => {
    const mushafs = {
      [EngineMushaf.MADINAH_1405]: { pages: { [ENGINE_FORMAT.PAGES]: PAGES_1405 } },
    };
    expect(parseEngineData({ ...ENGINE_DATA, mushafs })).toEqual({
      pages: PAGES,
      pages1405: PAGES_1405,
      ornaments: ORNAMENTS,
    });
  });

  it.each([
    ["no mushafs", {}],
    ["mushafs that are no object", { mushafs: "x" }],
    ["another mushaf only", { mushafs: { other: { pages: { qvp2: PAGES_1405 } } } }],
    [
      "1405 pages of another format only",
      { mushafs: { [EngineMushaf.MADINAH_1405]: { pages: { qvp1: PAGES_1405 } } } },
    ],
    [
      "1405 pages with a short digest",
      {
        mushafs: {
          [EngineMushaf.MADINAH_1405]: { pages: { qvp2: { ...PAGES_1405, sha256: "abc" } } },
        },
      },
    ],
  ])("keeps the 1441 pages and offers no 1405 pages from %s", (_label, extra) => {
    expect(parseEngineData({ ...ENGINE_DATA, ...extra })).toEqual({
      pages: PAGES,
      pages1405: null,
      ornaments: ORNAMENTS,
    });
  });

  it.each([
    ["no block", undefined],
    ["a block that is no object", "x"],
    ["no pages", { ornaments: ENGINE_DATA.ornaments }],
    ["pages of another format only", { ...ENGINE_DATA, pages: { qvp1: PAGES } }],
    [
      "an empty version",
      { ...ENGINE_DATA, pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, version: "" } } },
    ],
    [
      "a version that climbs out",
      { ...ENGINE_DATA, pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, version: "../.." } } },
    ],
    [
      "a version with a folder",
      { ...ENGINE_DATA, pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, version: "v1/x" } } },
    ],
    [
      "a version that names its folder",
      { ...ENGINE_DATA, pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, version: "." } } },
    ],
    [
      "a short digest",
      { ...ENGINE_DATA, pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, sha256: "abc" } } },
    ],
    [
      "a fractional size",
      { ...ENGINE_DATA, pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, bytes: 1.5 } } },
    ],
    [
      "an endless size",
      { ...ENGINE_DATA, pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, bytes: Infinity } } },
    ],
    [
      "no file list",
      { ...ENGINE_DATA, pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, fileList: undefined } } },
    ],
    [
      "a file list without a digest",
      {
        ...ENGINE_DATA,
        pages: { [ENGINE_FORMAT.PAGES]: { ...PAGES, fileList: { url: "x", bytes: 1 } } },
      },
    ],
  ])("offers no pages from %s", (_label, raw) => {
    expect(parseEngineData(raw)?.pages ?? null).toBeNull();
  });

  it.each([
    ["no ornaments", { pages: ENGINE_DATA.pages }],
    ["ornaments of another format only", { ...ENGINE_DATA, ornaments: { qvo1: ORNAMENTS } }],
    [
      "ornaments with a bad size",
      { ...ENGINE_DATA, ornaments: { [ENGINE_FORMAT.ORNAMENTS]: { ...ORNAMENTS, bytes: 0 } } },
    ],
  ])("offers the pages alone from %s", (_label, raw) => {
    expect(parseEngineData(raw)).toEqual({ pages: PAGES, pages1405: null, ornaments: null });
  });
});

describe("parseFileList", () => {
  const FILES = [
    { name: "001.qvp", bytes: 37486, sha256: SHA },
    { name: "empty.json", bytes: 0, sha256: SHA },
  ];

  it("reads the files, an empty one among them", () => {
    expect(parseFileList(JSON.stringify(FILES))).toEqual(FILES);
  });

  it.each([
    ["no text", null],
    ["text that is no JSON", "<html>"],
    ["no array", "{}"],
    ["an empty array", "[]"],
    ["a file outside the folder", JSON.stringify([{ ...FILES[0], name: "../x" }])],
    ["an absolute name", JSON.stringify([{ ...FILES[0], name: "/x" }])],
    ["a negative size", JSON.stringify([{ ...FILES[0], bytes: -1 }])],
    ["a size that is no number", JSON.stringify([{ ...FILES[0], bytes: "1" }])],
    ["a short digest", JSON.stringify([{ ...FILES[0], sha256: "abc" }])],
  ])("refuses %s", (_label, text) => {
    expect(parseFileList(text)).toBeNull();
  });
});

describe("getEngineSource", () => {
  it("is null while the server publishes only the block of released apps", async () => {
    fetchManifest.mockResolvedValue({
      baseUrl: "https://cdn.example/quran",
      engine: OLD_ENGINE,
    } as never);
    expect(await getEngineSource()).toBeNull();
  });

  it("is null when the manifest cannot be fetched", async () => {
    fetchManifest.mockResolvedValue(null);
    expect(await getEngineSource()).toBeNull();
  });

  it("resolves every asset against the manifest base", async () => {
    fetchManifest.mockResolvedValue({
      baseUrl: "https://cdn.example/quran/",
      engineData: ENGINE_DATA,
    } as never);
    const source = await getEngineSource();
    expect(source?.data).toEqual({ pages: PAGES, pages1405: null, ornaments: ORNAMENTS });
    expect(source?.assetUrl(PAGES)).toBe("https://cdn.example/quran/engine/v0.8.0/pages.zip");
    expect(source?.assetUrl(PAGES.fileList)).toBe(
      "https://cdn.example/quran/engine/v0.8.0/pages.files.json"
    );
  });

  it("reads a local block in developer builds, beside its files", async () => {
    process.env.EXPO_PUBLIC_QURAN_ENGINE_URL = "http://localhost:8790/engine.json";
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ENGINE_DATA,
    }) as never;
    const source = await getEngineSource();
    expect(fetchManifest).not.toHaveBeenCalled();
    expect(source?.assetUrl({ ...PAGES, url: "pages.zip" })).toBe(
      "http://localhost:8790/pages.zip"
    );
  });
});
