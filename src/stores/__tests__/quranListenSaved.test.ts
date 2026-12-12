jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { LISTEN_SAVED_STORE } from "@/constants/QuranListen";
import { isSaved, useListenSavedStore } from "@/stores/quranListenSaved";
import { LISTEN_VOICE } from "@/test-helpers/listenPlace";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
/* eslint-enable import/first */

const KAHF = { recitationId: LISTEN_VOICE.MINSHAWI, surah: 18 };
const YASIN = { recitationId: LISTEN_VOICE.MINSHAWI, surah: 36 };
const KAHF_HUSARY = { recitationId: LISTEN_VOICE.HUSARY, surah: 18 };

const saved = () => useListenSavedStore.getState().saved;
const { toggle, remove } = useListenSavedStore.getState();

const load = async (state: unknown) => {
  memoryKv.set(
    LISTEN_SAVED_STORE.NAME,
    JSON.stringify({ state, version: LISTEN_SAVED_STORE.VERSION })
  );
  await useListenSavedStore.persist.rehydrate();
};

describe("the surahs saved for later", () => {
  beforeEach(() => {
    resetMemoryKv();
    useListenSavedStore.setState({ saved: [] });
  });

  it("puts the latest saved first", () => {
    toggle(KAHF);
    toggle(YASIN);
    expect(saved()).toEqual([YASIN, KAHF]);
  });

  it("unsaves a surah saved in that voice", () => {
    toggle(KAHF);
    toggle(KAHF);
    expect(saved()).toEqual([]);
  });

  it("keeps the same surah in another voice as its own entry", () => {
    toggle(KAHF);
    toggle(KAHF_HUSARY);
    expect(isSaved(saved(), KAHF)).toBe(true);
    expect(isSaved(saved(), KAHF_HUSARY)).toBe(true);
    expect(isSaved(saved(), YASIN)).toBe(false);
  });

  it("removes one entry and leaves the rest", () => {
    toggle(KAHF);
    toggle(YASIN);
    remove(KAHF);
    expect(saved()).toEqual([YASIN]);
  });

  it("keeps the list on the device", () => {
    toggle(KAHF);
    const stored = JSON.parse(memoryKv.get(LISTEN_SAVED_STORE.NAME) ?? "null");
    expect(stored.state).toEqual({ saved: [KAHF] });
  });

  it("loads only the entries that name a surah in a voice", async () => {
    await load({
      saved: [KAHF, { surah: 36 }, { recitationId: 7, surah: 2 }, { ...YASIN, surah: 115 }, null],
    });
    expect(saved()).toEqual([KAHF]);
  });

  it("loads a damaged record as an empty list", async () => {
    await load({ saved: "Al-Kahf" });
    expect(saved()).toEqual([]);
  });

  it("loads a repeated entry once", async () => {
    await load({ saved: [KAHF, KAHF] });
    expect(saved()).toEqual([KAHF]);
  });
});
