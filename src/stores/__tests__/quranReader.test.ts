import { EnginePageSize } from "@/enums/quranReader";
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
  store.setState({ engineEnabled: false, pageSize: null });
  resetMemoryKv();
});

describe("quran-reader store", () => {
  it("starts with the engine off on a fresh install", async () => {
    await store.persist.rehydrate();
    expect(store.getState().engineEnabled).toBe(false);
  });

  it("starts the same on a 2.x install and leaves quran-storage untouched", async () => {
    memoryKv.set("quran-storage", QURAN_2X);
    await store.persist.rehydrate();
    expect(store.getState().engineEnabled).toBe(false);

    store.getState().setEngineEnabled(true);
    expect(memoryKv.get("quran-storage")).toBe(QURAN_2X);
    expect(JSON.parse(memoryKv.get("quran-reader")!)).toMatchObject({
      state: { engineEnabled: true },
      version: 1,
    });
  });

  it("reads its own stored settings back", async () => {
    memoryKv.set("quran-reader", JSON.stringify({ state: { engineEnabled: true }, version: 1 }));
    await store.persist.rehydrate();
    expect(store.getState().engineEnabled).toBe(true);
  });

  it("has no page size until the reader picks one, and keeps the pick", async () => {
    await store.persist.rehydrate();
    expect(store.getState().pageSize).toBeNull();

    store.getState().setPageSize(EnginePageSize.WHOLE);
    expect(JSON.parse(memoryKv.get("quran-reader")!)).toMatchObject({
      state: { pageSize: EnginePageSize.WHOLE },
    });
  });

  it("reads a stored page size back", async () => {
    memoryKv.set(
      "quran-reader",
      JSON.stringify({ state: { engineEnabled: true, pageSize: EnginePageSize.WHOLE }, version: 1 })
    );
    await store.persist.rehydrate();
    expect(store.getState().pageSize).toBe(EnginePageSize.WHOLE);
  });

  it("reads a store written before the page size as not picked", async () => {
    memoryKv.set("quran-reader", JSON.stringify({ state: { engineEnabled: true }, version: 1 }));
    await store.persist.rehydrate();
    expect(store.getState().pageSize).toBeNull();
  });
});
