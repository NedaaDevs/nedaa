import {
  BookmarkColor,
  HighlightColor,
  MushafVersion,
  QuranTheme,
  ReadAlongGranularity,
  ReaderViewMode,
  ScrollDirection,
  ShareCardStyle,
  SpreadPreference,
  DownloadStatus,
} from "@/enums/quran";
import { QURAN_REMINDER_ID, Weekday } from "@/enums/quranReminders";
import { useQuranStore } from "@/stores/quran";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { useHighlightStore } from "@/stores/quranHighlights";
import { useQuranRemindersStore } from "@/stores/quranReminders";
import { QURAN_LISTEN_MODE } from "@/types/quran-audio";
import { memoryKv } from "@/test-helpers/memoryKvStore";
import { QURAN_STORE_KEY } from "@/constants/DB";
import { TOTAL_PAGES } from "@/constants/Quran";
import { fixtureAtlas } from "@/test-helpers/engineAtlasMock";
import {
  type EngineAtlasJson,
  pageIndexFromAtlas,
  parseKey,
  resolveStoredPage,
  storedPageFor,
} from "@/utils/mushafAddress";

import quranDbFixture from "@/utils/__tests__/fixtures/engine/quran-db-pages.json";

// The kv-store as a 2.x install left it: one JSON envelope per persisted store.
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/reminders/rearmReminders", () => ({ rearmReminders: jest.fn() }));

const atlas = fixtureAtlas;
const index = pageIndexFromAtlas(atlas);

// Every ayah in reading order, "surah:ayah".
const allAyahKeys = atlas.surahs.flatMap((s) =>
  Array.from({ length: s.ayahs }, (_, i) => `${s.n}:${i + 1}`)
);
const split = (key: string): [number, number] => {
  const { surah, ayah } = parseKey(key);
  return [surah, ayah];
};

// quran.db's ayahs.page, the page 2.x bookmarks and highlights carry. It prints
// like the V1 edition, so it differs from the engine page for a few ayahs.
const quranDbOverrides: Record<string, number> = quranDbFixture.pages;
const quranDbPage = (key: string): number => quranDbOverrides[key] ?? index.pageOf(...split(key))!;

// Store shapes as master's partialize writes them, at persist version 0.
const envelope = (state: object) => JSON.stringify({ state, version: 0 });

const BOOKMARKS_2X = [
  { surah: 2, ayah: 255, page: 42, color: BookmarkColor.GARNET, createdAt: 1 },
  { surah: 5, ayah: 77, page: quranDbPage("5:77"), color: BookmarkColor.BRASS, createdAt: 2 },
  { surah: 15, ayah: 7, page: 262, color: BookmarkColor.PINE, createdAt: 3 },
  { surah: 114, ayah: 6, page: 604, color: BookmarkColor.INDIGO, createdAt: 4 },
];
const HIGHLIGHTS_2X = [
  { surah: 1, ayah: 1, page: 1, color: HighlightColor.RED, createdAt: 1 },
  { surah: 37, ayah: 130, page: 451, color: HighlightColor.GREEN, createdAt: 2 },
  { surah: 55, ayah: 17, page: quranDbPage("55:17"), color: HighlightColor.BLUE, createdAt: 3 },
];
const READER_2X = {
  currentPage: 121,
  currentVersion: MushafVersion.V1,
  quranTheme: QuranTheme.SEPIA,
  quranThemeOverride: true,
  lastReadPage: 121,
  readerMode: ReaderViewMode.MADINAH,
  readAlong: true,
  readAlongGranularity: ReadAlongGranularity.WORD,
  fontSize: 32,
  spreadPreference: SpreadPreference.ON,
  scrollDirection: ScrollDirection.VERTICAL,
  autoScrollSpeed: 40,
  libraryTab: "bookmarks",
  shareStyle: ShareCardStyle.TEXT,
  shareIncludeLogo: false,
  showMutashabihatMarkers: true,
  mutashabihatNotes: { "12": "note" },
  hasSeenQuranGuide: true,
  ornamentStyle: { ayahMarker: "classic" },
  ornamentResolved: { ayahMarker: { [MushafVersion.V1]: "classic" } },
  ornamentMeta: {},
  onboardingComplete: true,
  selectedVersion: MushafVersion.V1,
  darkOfferDismissed: { [MushafVersion.V4]: true },
  versionDownloads: {
    [MushafVersion.V1]: { status: DownloadStatus.COMPLETE, progress: null },
    [MushafVersion.V4]: {
      status: DownloadStatus.COMPLETE,
      progress: null,
      dark: { status: DownloadStatus.DOWNLOADING, progress: null },
    },
  },
};
const AUDIO_2X = {
  readerRecitationId: "husary-murattal",
  listenRecitationId: "minshawi-murattal",
  listenMode: QURAN_LISTEN_MODE.ADVANCE,
};
const REMINDERS_2X = {
  reminders: [
    {
      id: QURAN_REMINDER_ID,
      target: { kind: "surah", surah: 18 },
      schedule: { freq: "weekly", weekday: Weekday.THURSDAY, hour: 21, minute: 30 },
      enabled: true,
    },
  ],
};

const seed2x = () => {
  memoryKv.clear();
  memoryKv.set(
    "quran-bookmarks",
    envelope({ bookmarks: BOOKMARKS_2X, labels: { garnet: "Hifz" } })
  );
  memoryKv.set(
    "quran-highlights",
    envelope({ highlights: HIGHLIGHTS_2X, labels: { red: "Review" } })
  );
  memoryKv.set(QURAN_STORE_KEY, envelope(READER_2X));
  memoryKv.set("quran-audio-storage", envelope(AUDIO_2X));
  memoryKv.set("quran-reminders-storage", envelope(REMINDERS_2X));
};

describe("2.x reader data through today's stores", () => {
  beforeAll(seed2x);

  it("keeps bookmarks, their labels and their order", async () => {
    await useBookmarkStore.persist.rehydrate();
    const s = useBookmarkStore.getState();
    expect(s.bookmarks).toEqual(BOOKMARKS_2X);
    expect(s.labels).toEqual({ garnet: "Hifz" });
  });

  it("keeps highlights and their labels", async () => {
    await useHighlightStore.persist.rehydrate();
    const s = useHighlightStore.getState();
    expect(s.highlights).toEqual(HIGHLIGHTS_2X);
    expect(s.labels).toEqual({ red: "Review" });
  });

  it("keeps the reading place and every reader setting", async () => {
    await useQuranStore.persist.rehydrate();
    const s = useQuranStore.getState();
    const { versionDownloads, ...settings } = READER_2X;
    expect(s).toEqual(expect.objectContaining(settings));
    // An interrupted download reopens as idle; finished ones stay finished.
    expect(s.versionDownloads[MushafVersion.V1]?.status).toBe(DownloadStatus.COMPLETE);
    expect(s.versionDownloads[MushafVersion.V4]?.status).toBe(DownloadStatus.COMPLETE);
    expect(s.versionDownloads[MushafVersion.V4]?.dark?.status).toBe(DownloadStatus.IDLE);
    expect(versionDownloads[MushafVersion.V4].dark.status).toBe(DownloadStatus.DOWNLOADING);
  });

  it("keeps the reciter choices and migrates the unversioned audio state", async () => {
    await useQuranAudioStore.persist.rehydrate();
    const s = useQuranAudioStore.getState();
    expect(s.readerRecitationId).toBe(AUDIO_2X.readerRecitationId);
    expect(s.listenRecitationId).toBe(AUDIO_2X.listenRecitationId);
    expect(s.listenMode).toBe(AUDIO_2X.listenMode);
    expect(s.listenReciterChosen).toBe(true);
  });

  it("keeps the Kahf reminder's schedule and switch", async () => {
    await useQuranRemindersStore.persist.rehydrate();
    const r = useQuranRemindersStore.getState().getReminder(QURAN_REMINDER_ID);
    expect(r?.enabled).toBe(true);
    expect(r?.schedule).toEqual(REMINDERS_2X.reminders[0].schedule);
  });
});

describe("2.x addresses on engine pages", () => {
  it("places every one of the 6,236 ayahs on a page", () => {
    expect(allAyahKeys).toHaveLength(6236);
    for (const key of allAyahKeys) {
      const page = index.pageOf(...split(key));
      expect(page).toBeGreaterThanOrEqual(1);
      expect(page).toBeLessThanOrEqual(TOTAL_PAGES);
    }
  });

  it("names each page's first ayah on that page", () => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const first = index.firstAyahOn(page)!;
      expect(index.pageOf(first.surah, first.ayah)).toBe(page);
    }
    expect(index.firstAyahOn(1)).toEqual({ surah: 1, ayah: 1 });
    expect(index.firstAyahOn(604)).toEqual({ surah: 112, ayah: 1 });
  });

  it("lists each page's ayahs in order, every ayah once", () => {
    const listed: string[] = [];
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const onPage = index.ayahsOn(page);
      expect(onPage[0]).toEqual(index.firstAyahOn(page));
      for (const { surah, ayah } of onPage) {
        expect(index.pageOf(surah, ayah)).toBe(page);
        listed.push(`${surah}:${ayah}`);
      }
    }
    expect(listed).toEqual(allAyahKeys);
    expect(index.ayahsOn(0)).toEqual([]);
  });

  it("knows nothing outside the Mushaf", () => {
    expect(index.pageOf(1, 8)).toBeNull();
    expect(index.pageOf(115, 1)).toBeNull();
    expect(index.firstAyahOn(0)).toBeNull();
    expect(index.firstAyahOn(605)).toBeNull();
    expect(resolveStoredPage(index, 0, MushafVersion.V2)).toBeNull();
    expect(resolveStoredPage(index, 1.5, MushafVersion.V1)).toBeNull();
  });

  it("finds every saved bookmark and highlight by surah:ayah", () => {
    for (const ref of [...BOOKMARKS_2X, ...HIGHLIGHTS_2X]) {
      expect(index.pageOf(ref.surah, ref.ayah)).not.toBeNull();
    }
  });

  // Every ayah saved with the page the action sheet stores (quran.db's).
  it("finds the saved page wrong for exactly the 56 ayahs quran.db prints like V1", () => {
    const wrong = allAyahKeys.filter((key) => {
      return index.pageOf(...split(key)) !== quranDbPage(key);
    });
    expect(wrong).toHaveLength(56);
    expect(wrong).toEqual(Object.keys(quranDbOverrides));
  });

  it.each([MushafVersion.V2, MushafVersion.V4])("opens every %s page on the same page", (v) => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const resolved = resolveStoredPage(index, page, v)!;
      expect(resolved.page).toBe(page);
      expect({ surah: resolved.surah, ayah: resolved.ayah }).toEqual(index.firstAyahOn(page));
    }
  });

  it("opens a V1 page where its first ayah is printed: 25 pages move", () => {
    // V1's first ayah per page, read off quran.db's pages.
    const v1First = new Map<number, string>();
    for (const key of allAyahKeys) {
      const page = quranDbPage(key);
      if (!v1First.has(page)) v1First.set(page, key);
    }
    expect(v1First.size).toBe(TOTAL_PAGES);

    const moved: number[] = [];
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const resolved = resolveStoredPage(index, page, MushafVersion.V1)!;
      expect(`${resolved.surah}:${resolved.ayah}`).toBe(v1First.get(page));
      expect(resolved.page).toBe(index.pageOf(resolved.surah, resolved.ayah));
      if (resolved.page !== page || v1First.get(page) !== keyOf(index.firstAyahOn(page)!)) {
        moved.push(page);
      }
    }
    expect(moved).toHaveLength(25);
    expect(moved).toContain(READER_2X.lastReadPage);
  });
});

describe("the place a turn writes back", () => {
  it.each([MushafVersion.V2, MushafVersion.V4])("is the same page for %s", (v) => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      expect(storedPageFor(index, page, v)).toBe(page);
    }
  });

  it("is a V1 page that opens on the engine page turned to", () => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const stored = storedPageFor(index, page, MushafVersion.V1);
      expect(resolveStoredPage(index, stored, MushafVersion.V1)!.page).toBeLessThanOrEqual(page);
    }
  });

  it("keeps a V1 place where the reader left it", () => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const opened = resolveStoredPage(index, page, MushafVersion.V1)!.page;
      const back = storedPageFor(index, opened, MushafVersion.V1);
      expect(resolveStoredPage(index, back, MushafVersion.V1)!.page).toBe(opened);
    }
  });
});

describe("a damaged atlas", () => {
  it("is refused rather than walked past the last surah", () => {
    const broken: EngineAtlasJson = { ...atlas, pages: [[1, "1:1", "999:1", 0]] };
    expect(() => pageIndexFromAtlas(broken)).toThrow();
  });
});

const keyOf = (a: { surah: number; ayah: number }) => `${a.surah}:${a.ayah}`;
