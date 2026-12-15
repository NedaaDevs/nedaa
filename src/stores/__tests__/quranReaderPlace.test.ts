import { QURAN_READER_STORE_KEY, QURAN_STORE_KEY } from "@/constants/DB";
import { TOTAL_PAGES } from "@/constants/Quran";
import { MushafVersion } from "@/enums/quran";
import { EnginePageSize, PageTone, ReaderView, RecitationFollowLevel } from "@/enums/quranReader";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore as store } from "@/stores/quranReader";
import { fixtureAtlas } from "@/test-helpers/engineAtlasMock";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { pageIndexFromAtlas, resolveStoredPage } from "@/utils/mushafAddress";
import { initialEngineAyah, shows1405Note } from "@/utils/readingPlace";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

const index = pageIndexFromAtlas(fixtureAtlas);
const VERSIONS = [MushafVersion.V1, MushafVersion.V2, MushafVersion.V4] as const;
const PAGES = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1);

// A 2.x V1 reader's quran-storage, without any field of 3.0.
const QURAN_2X = JSON.stringify({
  state: { currentPage: 121, lastReadPage: 121, currentVersion: MushafVersion.V1 },
  version: 0,
});
// The reader store as a build before the reading place wrote it.
const READER_V1 = JSON.stringify({
  state: { engineEnabled: true, view: ReaderView.SIMPLE, followPages: false },
  version: 1,
});

beforeEach(() => {
  store.setState({ lastRead: null, note1405Seen: false });
  resetMemoryKv();
});

describe("the 2.x place on engine pages", () => {
  it("opens every page of every edition at the ayah resolveStoredPage names", () => {
    for (const version of VERSIONS) {
      for (const page of PAGES) {
        const resolved = resolveStoredPage(index, page, version)!;
        const place = initialEngineAyah({
          lastRead: null,
          lastReadPage: page,
          currentVersion: version,
          index,
        });
        expect(place).toEqual({ surah: resolved.surah, ayah: resolved.ayah });
        expect(index.pageOf(place.surah, place.ayah)).toBe(resolved.page);
      }
    }
  });

  it("keeps V2 and V4 on their page and moves 25 V1 pages", () => {
    const moved = (version: MushafVersion) =>
      PAGES.filter((page) => {
        const place = initialEngineAyah({
          lastRead: null,
          lastReadPage: page,
          currentVersion: version,
          index,
        });
        return (
          place.surah !== index.firstAyahOn(page)!.surah ||
          place.ayah !== index.firstAyahOn(page)!.ayah
        );
      });
    expect(moved(MushafVersion.V2)).toEqual([]);
    expect(moved(MushafVersion.V4)).toEqual([]);
    expect(moved(MushafVersion.V1)).toHaveLength(25);
  });

  it("prefers the saved ayah over the stored page", () => {
    const lastRead = { surah: 18, ayah: 10 };
    expect(
      initialEngineAyah({ lastRead, lastReadPage: 121, currentVersion: MushafVersion.V1, index })
    ).toBe(lastRead);
  });

  it("opens a stored page outside the Mushaf at its first ayah", () => {
    expect(
      initialEngineAyah({
        lastRead: null,
        lastReadPage: 0,
        currentVersion: MushafVersion.V2,
        index,
      })
    ).toEqual({ surah: 1, ayah: 1 });
  });
});

describe("the 1405 note", () => {
  it("shows to a V1 reader who has not seen it", () => {
    expect(shows1405Note({ version: MushafVersion.V1, seen: false })).toBe(true);
  });

  it("does not show again once seen", () => {
    expect(shows1405Note({ version: MushafVersion.V1, seen: true })).toBe(false);
  });

  it("never shows to V2 or V4 readers", () => {
    expect(shows1405Note({ version: MushafVersion.V2, seen: false })).toBe(false);
    expect(shows1405Note({ version: MushafVersion.V4, seen: false })).toBe(false);
  });
});

describe("the reading place in the reader store", () => {
  it("hydrates a 2.x install with its place intact and nothing mapped yet", async () => {
    memoryKv.set(QURAN_STORE_KEY, QURAN_2X);
    await useQuranStore.persist.rehydrate();
    await store.persist.rehydrate();

    expect(useQuranStore.getState()).toMatchObject({ currentPage: 121, lastReadPage: 121 });
    expect(store.getState()).toMatchObject({ lastRead: null, note1405Seen: false });
  });

  it("maps the 2.x place once, apart from quran-storage", async () => {
    memoryKv.set(QURAN_STORE_KEY, QURAN_2X);
    await useQuranStore.persist.rehydrate();
    await store.persist.rehydrate();

    const { lastReadPage, currentVersion } = useQuranStore.getState();
    const place = initialEngineAyah({ lastRead: null, lastReadPage, currentVersion, index });
    store.getState().adoptMappedPlace(place);
    store.getState().adoptMappedPlace({ surah: 2, ayah: 1 });

    expect(store.getState().lastRead).toEqual({ surah: 5, ayah: 77 });
    expect(memoryKv.get(QURAN_STORE_KEY)).toBe(QURAN_2X);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { lastRead: { surah: 5, ayah: 77 } },
      version: 2,
    });
  });

  it("reads a store written before the reading place, keeping its settings", async () => {
    memoryKv.set(QURAN_READER_STORE_KEY, READER_V1);
    await store.persist.rehydrate();

    expect(store.getState()).toMatchObject({
      engineEnabled: true,
      view: ReaderView.SIMPLE,
      followLevel: RecitationFollowLevel.OFF,
      lastRead: null,
      note1405Seen: false,
    });
  });

  it("brings back every saved field on the next launch", async () => {
    const saved = {
      engineEnabled: true,
      pageSize: EnginePageSize.WHOLE,
      pageTone: PageTone.SEPIA,
      view: ReaderView.SIMPLE,
      tajweedColours: true,
      followLevel: RecitationFollowLevel.OFF,
      lastRead: { surah: 18, ayah: 1 },
      note1405Seen: true,
    };
    store.setState(saved);
    const written = memoryKv.get(QURAN_READER_STORE_KEY) ?? "null";
    store.setState({ engineEnabled: false, pageSize: null, pageTone: null, view: null });
    store.setState({ tajweedColours: null, followLevel: RecitationFollowLevel.VERSE });
    store.setState({ lastRead: null, note1405Seen: false });
    memoryKv.set(QURAN_READER_STORE_KEY, written);

    await store.persist.rehydrate();

    expect(store.getState()).toMatchObject(saved);
  });

  it("saves the place and the seen note across launches", async () => {
    store.getState().saveLastRead({ surah: 18, ayah: 1 });
    store.getState().see1405Note();

    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { lastRead: { surah: 18, ayah: 1 }, note1405Seen: true },
    });
  });
});
