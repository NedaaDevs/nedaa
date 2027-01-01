import { Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import { MushafVersion, ReaderViewMode } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import { TOTAL_PAGES } from "@/constants/Quran";
import { openAtAyah, openPageNumber } from "@/services/quran-engine/ayahJump";
import { setShownMushaf } from "@/services/quran-engine/shownMushaf";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { fixtureAtlas, pageIndexOf } from "@/test-helpers/engineAtlasMock";
import {
  engineOpensAt,
  pageIndexFromAtlas,
  parseKey,
  resolveStoredPage,
  storedPageFor,
  type PageIndex,
} from "@/utils/mushafAddress";

import quranDbFixture from "@/utils/__tests__/fixtures/engine/quran-db-pages.json";

let mockIndex: PageIndex | null = null;
jest.mock("expo-device", () => ({ supportedCpuArchitectures: ["x86"] }));
jest.mock("@/services/quran-engine/engineAtlas", () => ({
  getEnginePageIndex: () => mockIndex,
}));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/reminders/rearmReminders", () => ({ rearmReminders: jest.fn() }));

const index = pageIndexFromAtlas(fixtureAtlas);
const allAyahKeys = fixtureAtlas.surahs.flatMap((s) =>
  Array.from({ length: s.ayahs }, (_, i) => `${s.n}:${i + 1}`)
);
// quran.db's page for an ayah: the page every writer carries, Classic's page.
const quranDbOverrides: Record<string, number> = quranDbFixture.pages;
const quranDbPage = (key: string): number => {
  const { surah, ayah } = parseKey(key);
  return quranDbOverrides[key] ?? index.pageOf(surah, ayah)!;
};
const opensAt = () => {
  const s = useQuranStore.getState();
  return engineOpensAt(index, s.currentPage, s.currentVersion, s.enginePlace);
};
const { setCurrentPage } = useQuranStore.getState();

beforeEach(() => {
  mockIndex = index;
  useQuranStore.setState({ currentPage: 1, enginePlace: null });
});

// Ayahs a stored page alone opens on another page than the printed one: V1's
// 1405 pages, and quran.db's 56 V1 pages in V2 and V4.
const STORED_PAGE_MISSES = {
  [MushafVersion.V1]: 258,
  [MushafVersion.V2]: 56,
  [MushafVersion.V4]: 56,
} as const;

describe.each([MushafVersion.V1, MushafVersion.V2, MushafVersion.V4])("in %s", (version) => {
  beforeEach(() => useQuranStore.setState({ currentVersion: version }));

  it("opens every ayah on the engine page that prints it, from any page beside it", () => {
    const misses: string[] = [];
    let storedAloneMisses = 0;
    for (const key of allAyahKeys) {
      const at = { ...parseKey(key), page: quranDbPage(key) };
      const printed = index.pageOf(at.surah, at.ayah)!;
      if (resolveStoredPage(index, at.page, version)!.page !== printed) storedAloneMisses++;
      for (let by = -1; by <= 1; by++) {
        const stood = printed + by;
        if (stood < 1 || stood > TOTAL_PAGES) continue;
        setCurrentPage(storedPageFor(index, stood, version), stood);
        openAtAyah(setCurrentPage, at);
        if (opensAt() !== printed) misses.push(`${key} after ${stood}`);
        if (useQuranStore.getState().currentPage !== at.page) misses.push(`${key} stored`);
      }
    }
    expect(misses).toEqual([]);
    // The sweep covers the ayahs a stored page alone would open wrong.
    expect(storedAloneMisses).toBe(STORED_PAGE_MISSES[version]);
  });
});

// 5:80 is on V1 page 121, which begins on engine page 120; a reminder
// opened from a cold start jumps there before the index is read.
it("opens a jump made before the index is read where its ayah is printed", () => {
  mockIndex = null;
  useQuranStore.setState({ currentVersion: MushafVersion.V1 });
  const at = { surah: 5, ayah: 80, page: 121 };
  openAtAyah(setCurrentPage, at);
  const s = useQuranStore.getState();
  expect(s.currentPage).toBe(121);
  expect(s.enginePlace).toBeNull();
  expect(s.pendingAyah).toEqual(at);
  expect(opensAt()).toBe(120);
  expect(engineOpensAt(index, 121, MushafVersion.V1, null, s.pendingAyah)).toBe(
    index.pageOf(5, 80)
  );
  expect(index.pageOf(5, 80)).toBe(121);
});

it("lets go of a pending jump on the next page write", () => {
  mockIndex = null;
  openAtAyah(setCurrentPage, { surah: 5, ayah: 80, page: 121 });
  setCurrentPage(122);
  expect(useQuranStore.getState().pendingAyah).toBeNull();
});

it("holds no pending jump when the engine page is known", () => {
  openAtAyah(setCurrentPage, { surah: 5, ayah: 80, page: 121 });
  expect(useQuranStore.getState().pendingAyah).toBeNull();
  expect(opensAt()).toBe(121);
});

describe("a page opened by its number", () => {
  const EDITIONS = Object.values(MushafVersion);
  const everyPage = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1);

  beforeEach(() => {
    useQuranReaderStore.setState({ engineEnabled: true });
    useQuranStore.setState({ readerMode: ReaderViewMode.MADINAH });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    setShownMushaf(EngineMushaf.MADINAH_1441);
  });

  it.each(
    Object.values(EngineMushaf).flatMap((mushaf) =>
      EDITIONS.map((version) => ({ mushaf, version }))
    )
  )("is that page of the $mushaf print, with $version saved", ({ mushaf, version }) => {
    const shown = pageIndexOf(mushaf);
    mockIndex = shown;
    setShownMushaf(mushaf);
    useQuranStore.setState({ currentVersion: version });
    const wrong = everyPage.filter((page) => {
      openPageNumber(setCurrentPage, page);
      const { currentPage, enginePlace } = useQuranStore.getState();
      // With the engine's own place, and from the saved page alone.
      return (
        currentPage !== storedPageFor(shown, page, version) ||
        engineOpensAt(shown, currentPage, version, enginePlace) !== page
      );
    });
    expect(wrong).toEqual([]);
  });

  // These two count the saved edition's own pages.
  it.each([
    ["Classic", () => useQuranReaderStore.setState({ engineEnabled: false })],
    [
      "Classic, on a phone that cannot run the engine",
      () => jest.replaceProperty(Platform, "OS", PlatformType.ANDROID),
    ],
    ["the text view", () => useQuranStore.setState({ readerMode: ReaderViewMode.TEXT })],
  ])("is the edition's own page in %s", (_reader, choose) => {
    mockIndex = pageIndexOf(EngineMushaf.MADINAH_1405);
    useQuranStore.setState({ currentVersion: MushafVersion.V4 });
    choose();
    const wrong = everyPage.filter((page) => {
      openPageNumber(setCurrentPage, page);
      return useQuranStore.getState().currentPage !== page;
    });
    expect(wrong).toEqual([]);
  });
});
