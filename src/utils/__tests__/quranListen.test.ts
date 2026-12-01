import { SURAH_DOWNLOAD_STATE } from "@/constants/QuranListen";
import {
  ALL_SURAHS,
  spokenMegabytes,
  surahDownloadState,
  visibleSurahs,
  wholePercent,
} from "@/utils/quranListen";

describe("visibleSurahs", () => {
  it("shows all 114 surahs with no query and no filter", () => {
    expect(visibleSurahs({ query: "  ", onDeviceOnly: false, downloaded: [] })).toEqual(ALL_SURAHS);
  });

  it.each([
    ["kahf", 18],
    ["الكهف", 18],
    ["18", 18],
  ])("finds %s", (query, surah) => {
    expect(visibleSurahs({ query, onDeviceOnly: false, downloaded: [] })).toContain(surah);
  });

  it("keeps the list to the device's surahs when asked", () => {
    expect(visibleSurahs({ query: "", onDeviceOnly: true, downloaded: [36, 18] })).toEqual([
      18, 36,
    ]);
  });

  it("applies the query within the device's surahs", () => {
    expect(visibleSurahs({ query: "kahf", onDeviceOnly: true, downloaded: [1, 36] })).toEqual([]);
  });
});

describe("surahDownloadState", () => {
  it("ranks a saved file over a transfer, and a transfer over a resume point", () => {
    expect(surahDownloadState({ downloaded: true, downloading: true, paused: true })).toBe(
      SURAH_DOWNLOAD_STATE.DONE
    );
    expect(surahDownloadState({ downloaded: false, downloading: true, paused: true })).toBe(
      SURAH_DOWNLOAD_STATE.DOWNLOADING
    );
    expect(surahDownloadState({ downloaded: false, downloading: false, paused: true })).toBe(
      SURAH_DOWNLOAD_STATE.PAUSED
    );
    expect(surahDownloadState({ downloaded: false, downloading: false, paused: false })).toBe(
      SURAH_DOWNLOAD_STATE.NONE
    );
  });
});

describe("figures", () => {
  it.each([
    [undefined, 0],
    [0.424, 42],
    [1.4, 100],
    [-1, 0],
  ])("rounds %s to %s percent", (fraction, percent) => {
    expect(wholePercent(fraction)).toBe(percent);
  });

  it("speaks bytes as megabytes to one place", () => {
    expect(spokenMegabytes(24 * 1024 * 1024)).toBe(24);
    expect(spokenMegabytes(1.26 * 1024 * 1024)).toBe(1.3);
  });
});
