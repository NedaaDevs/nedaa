import { QURAN_BOOKMARKS_STORE_KEY, QURAN_READER_STORE_KEY, QURAN_STORE_KEY } from "@/constants/DB";
import { AutoScrollSpeed } from "@/enums/quran";
import {
  EngineMushaf,
  EnginePageSize,
  PageTone,
  ReaderView,
  RecitationFollowLevel,
  RecitedWordLook,
} from "@/enums/quranReader";
import { useQuranReaderStore as store } from "@/stores/quranReader";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

// A 2.x reader's stored state, as quran-storage holds it.
const QURAN_2X = JSON.stringify({
  state: { currentPage: 121, quranTheme: "sepia", quranThemeOverride: true },
  version: 0,
});

beforeEach(() => {
  store.setState({
    engineEnabled: false,
    pageSize: null,
    view: null,
    pageTone: null,
    followLevel: RecitationFollowLevel.VERSE,
    recitedWordLook: RecitedWordLook.BAND,
    enginePagesDue: false,
    usageNoteSeen: false,
  });
  resetMemoryKv();
});

describe("quran-reader store", () => {
  it("starts with the engine on on a fresh install", () => {
    expect(store.getInitialState().engineEnabled).toBe(true);
  });

  it("turns the engine on for a 2.x install and leaves quran-storage untouched", async () => {
    memoryKv.set(QURAN_STORE_KEY, QURAN_2X);
    store.setState(store.getInitialState());
    await store.persist.rehydrate();
    expect(store.getState().engineEnabled).toBe(true);

    store.getState().setEngineEnabled(false);
    expect(memoryKv.get(QURAN_STORE_KEY)).toBe(QURAN_2X);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { engineEnabled: false },
      version: 4,
    });
  });

  describe("the new pages owed from onboarding", () => {
    it("are kept across a restart", async () => {
      memoryKv.set(
        QURAN_READER_STORE_KEY,
        JSON.stringify({ state: { enginePagesDue: true }, version: 3 })
      );
      await store.persist.rehydrate();
      expect(store.getState().enginePagesDue).toBe(true);
    });

    it("are written with the rest of the settings", () => {
      store.getState().setEnginePagesDue(true);
      expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
        state: { enginePagesDue: true },
      });
    });

    it("are dropped once the Classic reader is chosen", () => {
      store.getState().setEnginePagesDue(true);
      store.getState().setEngineEnabled(false);
      expect(store.getState().enginePagesDue).toBe(false);
    });

    it("read as not owed, and the usage line as not shown, from settings saved before", async () => {
      // The store's own defaults, not the reset above, are what a missing field reads as.
      store.setState(store.getInitialState());
      // Written after the reset, which persists the whole state over it.
      // Off, against the store's on, so the read shows the record was loaded.
      memoryKv.set(
        QURAN_READER_STORE_KEY,
        JSON.stringify({ state: { engineEnabled: false }, version: 3 })
      );
      await store.persist.rehydrate();
      expect(store.getInitialState()).toMatchObject({
        engineEnabled: true,
        enginePagesDue: false,
        usageNoteSeen: false,
      });
      expect(store.getState()).toMatchObject({
        engineEnabled: false,
        enginePagesDue: false,
        usageNoteSeen: false,
      });
    });
  });

  it("keeps the usage line as shown across a restart", async () => {
    store.getState().seeUsageNote();
    const saved = JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null");
    expect(saved).toMatchObject({ state: { usageNoteSeen: true } });

    expect(await launchWith(saved.state)).toMatchObject({ usageNoteSeen: true });
  });

  describe("moving to version 3", () => {
    const stored = (state: object, version: number) =>
      memoryKv.set(QURAN_READER_STORE_KEY, JSON.stringify({ state, version }));
    const place = { surah: 2, ayah: 255 };

    // Version 1: a follow switch, and the engine a developer choice.
    it("turns the engine on once from 1 and reads its follow switch as a level", async () => {
      stored(
        {
          engineEnabled: false,
          pageSize: EnginePageSize.LARGER,
          view: ReaderView.SIMPLE,
          followPages: false,
          lastRead: place,
          note1405Seen: true,
        },
        1
      );
      await store.persist.rehydrate();
      expect(store.getState()).toMatchObject({
        engineEnabled: true,
        pageSize: null,
        view: ReaderView.SIMPLE,
        followLevel: RecitationFollowLevel.OFF,
        lastRead: place,
        note1405Seen: true,
      });
      expect(store.getState()).not.toHaveProperty("followPages");
    });

    // Version 2 of the follow level: the engine still a developer choice.
    it("turns the engine on once from 2 and keeps everything else", async () => {
      stored(
        {
          engineEnabled: false,
          pageSize: EnginePageSize.LARGER,
          view: ReaderView.SIMPLE,
          followLevel: RecitationFollowLevel.WORD,
          autoScrollPace: AutoScrollSpeed.FAST,
          lastRead: place,
          note1405Seen: true,
        },
        2
      );
      await store.persist.rehydrate();
      expect(store.getState()).toMatchObject({
        engineEnabled: true,
        pageSize: null,
        view: ReaderView.SIMPLE,
        followLevel: RecitationFollowLevel.WORD,
        autoScrollPace: AutoScrollSpeed.FAST,
        lastRead: place,
        note1405Seen: true,
      });
    });

    // The test builds' version 2, written after the engine went on once.
    it("keeps the engine choice of a 2 with a follow switch", async () => {
      stored({ engineEnabled: false, followPages: false, lastRead: place }, 2);
      await store.persist.rehydrate();
      expect(store.getState()).toMatchObject({
        engineEnabled: false,
        followLevel: RecitationFollowLevel.OFF,
        lastRead: place,
      });
    });

    it("keeps Classic once chosen, through every later start", async () => {
      stored({ engineEnabled: false, followLevel: RecitationFollowLevel.WORD, lastRead: place }, 3);
      await store.persist.rehydrate();
      expect(store.getState()).toMatchObject({
        engineEnabled: false,
        followLevel: RecitationFollowLevel.WORD,
        lastRead: place,
      });
      await store.persist.rehydrate();
      expect(store.getState().engineEnabled).toBe(false);
    });

    it("reads a 4 through migration with every setting kept", () => {
      const saved = {
        engineEnabled: false,
        pageSize: EnginePageSize.WHOLE,
        followLevel: RecitationFollowLevel.OFF,
      };
      expect(store.persist.getOptions().migrate?.(saved, 4)).toEqual(saved);
    });

    it.each([
      ["a version it does not know", { engineEnabled: false }, 9],
      ["a state that is not an object", "off", 2],
    ])("starts on the defaults from %s", async (_name, state, version) => {
      store.setState(store.getInitialState());
      stored(state as object, version);
      await store.persist.rehydrate();
      expect(store.getState()).toMatchObject({
        engineEnabled: true,
        followLevel: RecitationFollowLevel.VERSE,
      });
    });
  });

  describe("moving to version 4", () => {
    const place = { surah: 2, ayah: 255 };
    const others = {
      engineEnabled: false,
      pageTone: PageTone.SEPIA,
      view: ReaderView.SIMPLE,
      followLevel: RecitationFollowLevel.WORD,
      lastRead: place,
      note1405Seen: true,
    };
    const migrate = (state: object, version: number) =>
      store.persist.getOptions().migrate?.(state, version);

    it.each([
      ["a larger pick", EnginePageSize.LARGER],
      ["a whole pick", EnginePageSize.WHOLE],
      ["no pick", null],
    ])("clears the page size of a 3 with %s and keeps every other setting", (_name, pageSize) => {
      expect(migrate({ ...others, pageSize }, 3)).toEqual({ ...others, pageSize: null });
    });

    it.each([1, 2])("clears the page size of a %i too", (version) => {
      expect(migrate({ ...others, pageSize: EnginePageSize.LARGER }, version)).toMatchObject({
        ...others,
        engineEnabled: true,
        pageSize: null,
      });
    });

    it("clears a stored pick once and keeps the next pick", async () => {
      memoryKv.set(
        QURAN_READER_STORE_KEY,
        JSON.stringify({ state: { ...others, pageSize: EnginePageSize.LARGER }, version: 3 })
      );
      await store.persist.rehydrate();
      expect(store.getState()).toMatchObject({ ...others, pageSize: null });

      store.getState().setPageSize(EnginePageSize.LARGER);
      await store.persist.rehydrate();
      expect(store.getState().pageSize).toBe(EnginePageSize.LARGER);
    });
  });

  it("reads its own stored settings back", async () => {
    memoryKv.set(
      QURAN_READER_STORE_KEY,
      JSON.stringify({ state: { engineEnabled: true }, version: 2 })
    );
    await store.persist.rehydrate();
    expect(store.getState().engineEnabled).toBe(true);
  });

  it("has no page size until the reader picks one, and keeps the pick", async () => {
    await store.persist.rehydrate();
    expect(store.getState().pageSize).toBeNull();

    store.getState().setPageSize(EnginePageSize.WHOLE);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { pageSize: EnginePageSize.WHOLE },
    });
  });

  it("reads a stored page size back", async () => {
    memoryKv.set(
      QURAN_READER_STORE_KEY,
      JSON.stringify({ state: { engineEnabled: true, pageSize: EnginePageSize.WHOLE }, version: 4 })
    );
    await store.persist.rehydrate();
    expect(store.getState().pageSize).toBe(EnginePageSize.WHOLE);
  });

  it("starts with whole-verse follow and persists a word-by-word choice", async () => {
    expect(store.getInitialState().followLevel).toBe(RecitationFollowLevel.VERSE);

    store.getState().setFollowLevel(RecitationFollowLevel.WORD);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { followLevel: RecitationFollowLevel.WORD },
      version: 4,
    });
  });

  it.each([
    [true, RecitationFollowLevel.VERSE],
    [false, RecitationFollowLevel.OFF],
  ])("migrates the version 1 follow switch from %s", async (followPages, followLevel) => {
    memoryKv.set(
      QURAN_READER_STORE_KEY,
      JSON.stringify({ state: { followPages, engineEnabled: true }, version: 1 })
    );
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({ followLevel, engineEnabled: true });
    const written = JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null");
    expect(written).toMatchObject({ state: { followLevel, engineEnabled: true }, version: 4 });
    expect(written.state).not.toHaveProperty("followPages");
  });

  it("reads a store written before the follow switch as following", async () => {
    await jest.isolateModulesAsync(async () => {
      // A fresh store, as on an app launch, reading a record without the switch.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const kv: typeof import("expo-sqlite/kv-store") = require("expo-sqlite/kv-store");
      kv.default.setItemSync(
        QURAN_READER_STORE_KEY,
        JSON.stringify({ state: { engineEnabled: true }, version: 2 })
      );
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh: typeof import("@/stores/quranReader") = require("@/stores/quranReader");
      await new Promise(process.nextTick);

      expect(fresh.useQuranReaderStore.persist.hasHydrated()).toBe(true);
      expect(fresh.useQuranReaderStore.getState()).toMatchObject({
        engineEnabled: true,
        followLevel: RecitationFollowLevel.VERSE,
      });
    });
  });

  it("reads a store written before the page size as not picked", async () => {
    memoryKv.set(
      QURAN_READER_STORE_KEY,
      JSON.stringify({ state: { engineEnabled: true }, version: 2 })
    );
    await store.persist.rehydrate();
    expect(store.getState().pageSize).toBeNull();
  });

  it("marks the recited word with a band until the reader picks a coloured word, and keeps it", () => {
    expect(store.getInitialState().recitedWordLook).toBe(RecitedWordLook.BAND);

    store.getState().setRecitedWordLook(RecitedWordLook.COLOURED);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { recitedWordLook: RecitedWordLook.COLOURED },
      version: 4,
    });
  });

  // A fresh store, as on an app launch after the update, reading a saved record.
  const launchWith = async (state: object) => {
    let read: ReturnType<typeof store.getState> | null = null;
    await jest.isolateModulesAsync(async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const kv: typeof import("expo-sqlite/kv-store") = require("expo-sqlite/kv-store");
      kv.default.setItemSync(QURAN_READER_STORE_KEY, JSON.stringify({ state, version: 3 }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh: typeof import("@/stores/quranReader") = require("@/stores/quranReader");
      await new Promise(process.nextTick);
      expect(fresh.useQuranReaderStore.persist.hasHydrated()).toBe(true);
      read = fresh.useQuranReaderStore.getState();
    });
    return read;
  };

  it("keeps the band for a reader whose settings were saved before the choice", async () => {
    const saved = { engineEnabled: true, followLevel: RecitationFollowLevel.WORD };
    expect(await launchWith(saved)).toMatchObject({
      ...saved,
      recitedWordLook: RecitedWordLook.BAND,
    });
  });

  it("reads a saved word look back, and one it does not offer as the band", async () => {
    expect(await launchWith({ recitedWordLook: RecitedWordLook.COLOURED })).toMatchObject({
      recitedWordLook: RecitedWordLook.COLOURED,
    });
    expect(await launchWith({ recitedWordLook: "glow" })).toMatchObject({
      recitedWordLook: RecitedWordLook.BAND,
    });
  });

  it("reads a saved mushaf back, and 1441 for none or one it does not know", async () => {
    const { MADINAH_1441, MADINAH_1405 } = EngineMushaf;
    expect(await launchWith({ mushaf: MADINAH_1405 })).toMatchObject({ mushaf: MADINAH_1405 });
    expect(await launchWith({ engineEnabled: true })).toMatchObject({ mushaf: MADINAH_1441 });
    expect(await launchWith({ mushaf: "other" })).toMatchObject({ mushaf: MADINAH_1441 });
    store.getState().setMushaf(MADINAH_1405);
    const saved = JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY)!);
    expect(saved.state).toMatchObject({ mushaf: MADINAH_1405 });
  });

  // A pace this build does not offer, as a later version may save.
  const readPace = async (autoScrollPace: unknown) => {
    memoryKv.set(
      QURAN_READER_STORE_KEY,
      JSON.stringify({ state: { engineEnabled: true, autoScrollPace }, version: 1 })
    );
    await store.persist.rehydrate();
    return store.getState().autoScrollPace;
  };

  it("reads a saved pace it does not offer as none picked", async () => {
    store.setState({ autoScrollPace: AutoScrollSpeed.FAST });
    expect(await readPace("glide")).toBeNull();
    expect(store.getState().engineEnabled).toBe(true);
  });

  it("keeps a saved pace it offers", async () => {
    expect(await readPace(AutoScrollSpeed.SLOW)).toBe(AutoScrollSpeed.SLOW);
  });
});

// The unreadable mark has no reset, so this case runs on its own copy of the
// store and of the mark.
describe("quran-reader store with unreadable stored settings", () => {
  it("reports itself unreadable and keeps the defaults", async () => {
    await jest.isolateModulesAsync(async () => {
      // A static import is hoisted out of the callback, so each fresh load is a require.
      // The record goes in through the storage the fresh store reads.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const kv: typeof import("expo-sqlite/kv-store") = require("expo-sqlite/kv-store");
      kv.default.setItemSync(QURAN_READER_STORE_KEY, "{ not json");
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh: typeof import("@/stores/quranReader") = require("@/stores/quranReader");
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const read: typeof import("@/utils/persistRead") = require("@/utils/persistRead");
      // The store reads its settings once, as it is created, as on an app launch.
      await new Promise(process.nextTick);

      expect(fresh.useQuranReaderStore.persist.hasHydrated()).toBe(false);
      expect(read.isPersistUnreadable(fresh.useQuranReaderStore.persist)).toBe(true);
      expect(fresh.useQuranReaderStore.getState()).toMatchObject({
        engineEnabled: true,
        pageSize: null,
      });
    });
  });

  it("has no reader view until the reader chooses one, and keeps the choice", async () => {
    memoryKv.set(QURAN_STORE_KEY, QURAN_2X);
    await store.persist.rehydrate();
    expect(store.getState().view).toBeNull();

    store.getState().setView(ReaderView.SIMPLE);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { view: ReaderView.SIMPLE },
    });
    expect(memoryKv.get(QURAN_STORE_KEY)).toBe(QURAN_2X);
  });
});

describe("hiding the status bar while reading", () => {
  beforeEach(() => store.setState(store.getInitialState()));

  it("starts on", () => {
    expect(store.getInitialState().hideStatusBar).toBe(true);
  });

  it("keeps a choice to leave it showing", async () => {
    store.getState().setHideStatusBar(false);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { hideStatusBar: false },
    });

    const saved = memoryKv.get(QURAN_READER_STORE_KEY)!;
    store.setState(store.getInitialState());
    memoryKv.set(QURAN_READER_STORE_KEY, saved);
    await store.persist.rehydrate();
    expect(store.getState().hideStatusBar).toBe(false);
  });

  it.each([3, 4])("reads version %i settings saved without the choice as on", async (version) => {
    memoryKv.set(
      QURAN_READER_STORE_KEY,
      JSON.stringify({ state: { engineEnabled: true, view: ReaderView.SIMPLE }, version })
    );
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({ view: ReaderView.SIMPLE, hideStatusBar: true });
  });
});

describe("the page text size", () => {
  it.each([
    { saved: 2, opens: 2 },
    { saved: 9, opens: 3 },
    { saved: -1, opens: 0 },
    { saved: 1.5, opens: 1 },
    { saved: "2", opens: 0 },
    { saved: undefined, opens: 0 },
  ])("saved as $saved opens at step $opens", async ({ saved, opens }) => {
    store.setState(store.getInitialState());
    memoryKv.set(
      QURAN_READER_STORE_KEY,
      JSON.stringify({ state: { pageTextStep: saved }, version: 4 })
    );
    await store.persist.rehydrate();
    expect(store.getState().pageTextStep).toBe(opens);
  });

  it("is saved as it is set", () => {
    store.setState(store.getInitialState());
    store.getState().setPageTextStep(2);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { pageTextStep: 2 },
    });
  });
});

describe("two pages on a screen where they fit", () => {
  it("starts on", () => {
    expect(store.getInitialState().twoPages).toBe(true);
  });

  it("keeps a choice of one page", async () => {
    store.setState(store.getInitialState());
    store.getState().setTwoPages(false);
    expect(JSON.parse(memoryKv.get(QURAN_READER_STORE_KEY) ?? "null")).toMatchObject({
      state: { twoPages: false },
      version: 4,
    });
  });

  it("reads settings saved before the choice existed as two pages", async () => {
    store.setState(store.getInitialState());
    memoryKv.set(
      QURAN_READER_STORE_KEY,
      JSON.stringify({ state: { engineEnabled: true, pageSize: null }, version: 3 })
    );
    await store.persist.rehydrate();
    expect(store.getState().twoPages).toBe(true);
  });

  // Bookmarks live in their own store; the 2.x reader state in quran-storage.
  const BOOKMARKS = JSON.stringify({
    state: { bookmarks: [{ surah: 18, ayah: 10, color: "green" }] },
    version: 0,
  });

  it("opens a 2.x install on two pages and leaves its bookmarks and page", async () => {
    store.setState(store.getInitialState());
    memoryKv.delete(QURAN_READER_STORE_KEY);
    memoryKv.set(QURAN_STORE_KEY, QURAN_2X);
    memoryKv.set(QURAN_BOOKMARKS_STORE_KEY, BOOKMARKS);
    await store.persist.rehydrate();
    expect(store.getState().twoPages).toBe(true);

    store.getState().setTwoPages(false);
    expect(memoryKv.get(QURAN_STORE_KEY)).toBe(QURAN_2X);
    expect(memoryKv.get(QURAN_BOOKMARKS_STORE_KEY)).toBe(BOOKMARKS);
  });

  it("keeps every field of today's v3 settings and adds two pages", async () => {
    const saved = {
      engineEnabled: false,
      pageSize: EnginePageSize.WHOLE,
      pageTone: PageTone.SEPIA,
      view: ReaderView.FULL,
      tajweedColours: true,
      autoScrollPace: AutoScrollSpeed.FAST,
      followLevel: RecitationFollowLevel.OFF,
      recitedWordLook: RecitedWordLook.COLOURED,
      lastRead: { surah: 36, ayah: 12 },
      note1405Seen: true,
    };
    store.setState(store.getInitialState());
    memoryKv.set(QURAN_READER_STORE_KEY, JSON.stringify({ state: saved, version: 3 }));
    memoryKv.set(QURAN_BOOKMARKS_STORE_KEY, BOOKMARKS);
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({ ...saved, pageSize: null, twoPages: true });
    expect(memoryKv.get(QURAN_BOOKMARKS_STORE_KEY)).toBe(BOOKMARKS);
  });
});
