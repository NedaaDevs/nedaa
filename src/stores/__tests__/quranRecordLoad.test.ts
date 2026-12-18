import { LOG_EVENT } from "@/constants/LogEvents";
import { PERSIST_FAILURE, PERSIST_STORE } from "@/constants/logEvents/persist";
import { QURAN_STORE_KEY } from "@/constants/DB";
import { AUTO_SCROLL_SPEED_LEVELS, FONT_SIZE_MAX, QURAN_LIBRARY_TAB } from "@/constants/Quran";
import {
  DownloadStatus,
  MushafVersion,
  OrnamentCategory,
  QuranTheme,
  ReadAlongGranularity,
  ReaderViewMode,
  ScrollDirection,
  ShareCardStyle,
  SpreadPreference,
} from "@/enums/quran";
import type { QuranState } from "@/types/quran";

const mockRead = jest.fn<Promise<string | null>, [string]>();
const mockWrite = jest.fn(async (_key: string, _value: string) => {});
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockRead(key),
    getItemSync: () => null,
    setItem: (key: string, value: string) => mockWrite(key, value),
    removeItem: async () => {},
  },
}));

const mockEvent = jest.fn();
jest.mock("@/utils/appLogger", () => {
  const { AppLogger } = jest.requireActual<typeof import("@/utils/appLogger")>("@/utils/appLogger");
  return { AppLogger: { ...AppLogger, event: mockEvent } };
});

const SAVED_PAGE = 121;
const TURNED_PAGE = 122;
// Every field a 2.x build saves, each away from its default.
const SAVED = {
  currentPage: SAVED_PAGE,
  currentVersion: MushafVersion.V1,
  quranTheme: QuranTheme.DARK,
  quranThemeOverride: true,
  lastReadPage: SAVED_PAGE,
  readerMode: ReaderViewMode.TEXT,
  readAlong: true,
  readAlongGranularity: ReadAlongGranularity.AYAH,
  fontSize: FONT_SIZE_MAX,
  spreadPreference: SpreadPreference.OFF,
  scrollDirection: ScrollDirection.VERTICAL,
  autoScrollSpeed: AUTO_SCROLL_SPEED_LEVELS[0],
  libraryTab: QURAN_LIBRARY_TAB.BOOKMARKS,
  shareStyle: ShareCardStyle.TEXT,
  shareIncludeLogo: false,
  showMutashabihatMarkers: true,
  mutashabihatNotes: { "2:35": "note" },
  hasSeenQuranGuide: true,
  ornamentStyle: { [OrnamentCategory.AYAH_MARKER]: "classic" },
  ornamentResolved: { [OrnamentCategory.AYAH_MARKER]: { [MushafVersion.V1]: "classic" } },
  ornamentMeta: {},
  onboardingComplete: true,
  selectedVersion: MushafVersion.V1,
  darkOfferDismissed: { [MushafVersion.V4]: true },
  versionDownloads: {
    [MushafVersion.V1]: { status: DownloadStatus.COMPLETE, progress: null },
  },
} satisfies Partial<QuranState>;
const RECORD = JSON.stringify({ state: SAVED, version: 0 });
// Saved fields a 2.x record lacks, at their defaults.
const ADDED = { enginePlace: null, classicEditionGone: false } satisfies Partial<QuranState>;

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

// A fresh store over a read the test ends.
const open = () => {
  let land!: (record: string | null) => void;
  let fail!: (error: Error) => void;
  mockRead.mockReturnValue(
    new Promise((resolve, reject) => {
      land = resolve;
      fail = reject;
    })
  );
  let store!: typeof import("@/stores/quran").useQuranStore;
  let read!: typeof import("@/utils/persistRead");
  jest.isolateModules(() => {
    store = jest.requireActual<typeof import("@/stores/quran")>("@/stores/quran").useQuranStore;
    read = jest.requireActual<typeof import("@/utils/persistRead")>("@/utils/persistRead");
  });
  return {
    store,
    unreadable: () => read.isPersistUnreadable(store.persist),
    land: (record: string | null) => {
      land(record);
      return settle();
    },
    fail: () => {
      fail(new Error("read failed"));
      return settle();
    },
  };
};

const onDisk = () => {
  const [key, value] = mockWrite.mock.calls.at(-1) ?? [];
  expect(key).toBe(QURAN_STORE_KEY);
  return JSON.parse(value!).state;
};
const pageOnDisk = () => onDisk().lastReadPage;

beforeEach(() => {
  mockWrite.mockClear();
  mockEvent.mockClear();
});

describe("the saved Quran record", () => {
  it("is not written over while it loads, and opens on its own page", async () => {
    const { store, land } = open();
    // The screen's mount writes these two; each set would save the whole record.
    store.getState().setReaderActive(true);
    store.getState().setJumpReturn(null);
    store.getState().setCurrentPage(TURNED_PAGE);
    expect(mockWrite).not.toHaveBeenCalled();

    await land(RECORD);
    expect(store.getState().lastReadPage).toBe(SAVED_PAGE);

    store.getState().setCurrentPage(TURNED_PAGE);
    expect(pageOnDisk()).toBe(TURNED_PAGE);
  });

  it("keeps every field a 2.x build saved, through the load and the first write", async () => {
    const { store, land } = open();
    store.getState().setCurrentPage(TURNED_PAGE);
    store.getState().setOnboardingComplete();
    store.getState().setSelectedVersion(MushafVersion.V2);
    expect(mockWrite).not.toHaveBeenCalled();

    await land(RECORD);
    expect(store.getState()).toMatchObject(SAVED);
    expect(mockWrite).not.toHaveBeenCalled();

    // A set of an unsaved field writes the whole record as it stands.
    store.getState().setReaderActive(true);
    expect(mockWrite).toHaveBeenCalledTimes(1);
    expect(onDisk()).toEqual({ ...SAVED, ...ADDED });
  });

  it("takes a change made as it lands, beside the fields it loaded", async () => {
    const { store, land } = open();
    const stop = store.subscribe(() => {
      stop();
      store.getState().setCurrentPage(TURNED_PAGE);
    });
    await land(RECORD);
    expect(mockWrite).toHaveBeenCalledTimes(1);
    expect(onDisk()).toEqual({
      ...SAVED,
      ...ADDED,
      currentPage: TURNED_PAGE,
      lastReadPage: TURNED_PAGE,
    });
  });

  it("is kept for the next launch when the read fails", async () => {
    const { store, fail, unreadable } = open();
    expect(unreadable()).toBe(false);
    await fail();
    // Its waiters stop waiting, so the reader's place still saves.
    expect(unreadable()).toBe(true);
    expect(mockEvent).toHaveBeenCalledTimes(1);
    expect(mockEvent).toHaveBeenCalledWith(
      LOG_EVENT.PERSIST_HYDRATE_FAILED,
      { store: PERSIST_STORE.QURAN, kind: PERSIST_FAILURE.READ, version: -1 },
      undefined
    );
    store.getState().setCurrentPage(TURNED_PAGE);
    expect(store.getState().currentPage).toBe(TURNED_PAGE);
    expect(store.persist.hasHydrated()).toBe(false);
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it("starts with the first turn on a new install", async () => {
    const { store, land, unreadable } = open();
    await land(null);
    expect(store.persist.hasHydrated()).toBe(true);
    expect(unreadable()).toBe(false);
    expect(mockEvent).not.toHaveBeenCalled();
    store.getState().setCurrentPage(TURNED_PAGE);
    expect(pageOnDisk()).toBe(TURNED_PAGE);
  });

  it("is replaced when its text is broken, as no launch could read it", async () => {
    const { store, land } = open();
    await land("{");
    expect(mockEvent).toHaveBeenCalledTimes(1);
    expect(mockEvent).toHaveBeenCalledWith(
      LOG_EVENT.PERSIST_HYDRATE_FAILED,
      { store: PERSIST_STORE.QURAN, kind: PERSIST_FAILURE.READ, version: -1 },
      undefined
    );
    store.getState().setCurrentPage(TURNED_PAGE);
    expect(pageOnDisk()).toBe(TURNED_PAGE);
  });
});
