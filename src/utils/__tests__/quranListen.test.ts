import { MURATTAL_STYLE, SURAH_DOWNLOAD_STATE } from "@/constants/QuranListen";
import type { QuranRecitation } from "@/types/quran-audio";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import {
  ALL_SURAHS,
  canStartDownload,
  downloadSpokenLabel,
  spokenMegabytes,
  spokenSize,
  surahBytesOf,
  styleLabel,
  surahDownloadState,
  visibleSurahs,
  voiceLine,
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

  it("ranks a queued surah over a failure, and a failure over a resume point", () => {
    const idle = { downloaded: false, downloading: false, paused: true };

    expect(surahDownloadState({ ...idle, queued: true, failed: true })).toBe(
      SURAH_DOWNLOAD_STATE.WAITING
    );
    expect(surahDownloadState({ ...idle, queued: true, heldForWifi: true })).toBe(
      SURAH_DOWNLOAD_STATE.WAITING_WIFI
    );
    expect(surahDownloadState({ ...idle, failed: true })).toBe(SURAH_DOWNLOAD_STATE.FAILED);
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

describe("spokenSize", () => {
  const t = i18n.t.bind(i18n);
  beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));

  it("says megabytes under a gigabyte and gigabytes from one", () => {
    expect(spokenSize(t, 24 * 1024 ** 2)).toBe(
      t("a11y.quran.listen.sizeMegabytes", { size: "24" })
    );
    expect(spokenSize(t, 2.74 * 1024 ** 3)).toBe(
      t("a11y.quran.listen.sizeGigabytes", { size: "2.7" })
    );
  });
});

describe("one answer for each download question", () => {
  const t = i18n.t.bind(i18n);
  beforeAll(() => usePreferencesStore.setState({ useWesternNumerals: true }));

  it("offers a download where a tap would start, resume or retry one", () => {
    const offered = Object.values(SURAH_DOWNLOAD_STATE).filter(canStartDownload);
    expect(offered.sort()).toEqual(
      [SURAH_DOWNLOAD_STATE.NONE, SURAH_DOWNLOAD_STATE.PAUSED, SURAH_DOWNLOAD_STATE.FAILED].sort()
    );
  });

  it("reads a surah's size from its recitation, zero when unknown", () => {
    const recitation = { surahBytes: [10, 20] } as unknown as QuranRecitation;
    expect(surahBytesOf(recitation, 2)).toBe(20);
    expect(surahBytesOf(recitation, 3)).toBe(0);
    expect(surahBytesOf(null, 1)).toBe(0);
  });

  it("names the surah to download, with its size when known", () => {
    expect(downloadSpokenLabel(t, "Al-Kahf", 24 * 1024 ** 2)).toBe(
      t("a11y.quran.listen.downloadSurahNamed", { name: "Al-Kahf", size: "24" })
    );
    expect(downloadSpokenLabel(t, "Al-Kahf", 0)).toBe(
      t("a11y.quran.listen.downloadSurahUnsized", { name: "Al-Kahf" })
    );
  });
});

describe("voiceLine", () => {
  const t = i18n.t.bind(i18n);
  afterEach(() => i18n.changeLanguage("en"));

  it("names the reciter, then the style", () => {
    expect(voiceLine(t, "Maher Al-Muaiqly", MURATTAL_STYLE)).toBe("Maher Al-Muaiqly · Murattal");
  });

  it("names both in Arabic, the reciter first", async () => {
    await i18n.changeLanguage("ar");
    expect(voiceLine(t, "ماهر المعيقلي", MURATTAL_STYLE)).toBe("ماهر المعيقلي · مرتّل");
  });

  it("shows the style alone while the reciter is unknown", () => {
    expect(voiceLine(t, "", MURATTAL_STYLE)).toBe(styleLabel(t, MURATTAL_STYLE));
  });
});

describe("styleLabel", () => {
  const t = i18n.t.bind(i18n);

  it("names a style in the app's language", () => {
    expect(styleLabel(t, MURATTAL_STYLE)).toBe("Murattal");
  });

  it("keeps a style it has no word for", () => {
    expect(styleLabel(t, "Hadr")).toBe("Hadr");
  });
});
