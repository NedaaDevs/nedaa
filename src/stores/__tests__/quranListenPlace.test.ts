jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { LISTEN_PLACE, LISTEN_PLACE_STORE } from "@/constants/QuranListen";
import { useListenPlaceStore, type ListenPlace } from "@/stores/quranListenPlace";
import { finishedPlace, LISTEN_VOICE, stoppedPlace } from "@/test-helpers/listenPlace";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
/* eslint-enable import/first */

const recent = () => useListenPlaceStore.getState().recent;
const record = (place: ListenPlace) => useListenPlaceStore.getState().record(place);

const load = async (state: unknown, version: number = LISTEN_PLACE_STORE.VERSION) => {
  memoryKv.set(LISTEN_PLACE_STORE.NAME, JSON.stringify({ state, version }));
  await useListenPlaceStore.persist.rehydrate();
};

describe("the recently played surahs", () => {
  beforeEach(() => {
    resetMemoryKv();
    useListenPlaceStore.setState({ recent: [] });
  });

  it("puts the latest first", () => {
    record(stoppedPlace(18));
    record(stoppedPlace(36));
    expect(recent().map((e) => e.surah)).toEqual([36, 18]);
  });

  it("keeps one entry for a surah in a voice, moved to the front when it plays again", () => {
    record(stoppedPlace(18, { position: 760 }));
    record(stoppedPlace(36));
    record(stoppedPlace(18, { position: 800 }));
    expect(recent()).toEqual([stoppedPlace(18, { position: 800 }), stoppedPlace(36)]);
  });

  it("keeps the same surah in another voice as its own entry", () => {
    record(stoppedPlace(18));
    record(stoppedPlace(18, { recitationId: LISTEN_VOICE.HUSARY }));
    expect(recent()).toHaveLength(2);
  });

  it("keeps only the last ten", () => {
    for (let surah = 1; surah <= LISTEN_PLACE.RECENT_MAX + 2; surah++) record(stoppedPlace(surah));
    expect(recent()).toHaveLength(LISTEN_PLACE.RECENT_MAX);
    expect(recent()[0].surah).toBe(LISTEN_PLACE.RECENT_MAX + 2);
    expect(recent().map((e) => e.surah)).not.toContain(1);
  });

  it("loads a record holding a single place as a list of that place", async () => {
    await load(
      { place: { recitationId: LISTEN_VOICE.MINSHAWI, surah: 18, position: 760, duration: 1640 } },
      0
    );

    expect(recent()).toEqual([stoppedPlace(18, { position: 760, duration: 1640 })]);
    expect(useListenPlaceStore.getState()).not.toHaveProperty("place");
  });

  it("loads a record holding no place as an empty list", async () => {
    await load({ place: null }, 0);
    expect(recent()).toEqual([]);
  });

  it("loads a damaged list as an empty one", async () => {
    await load({ recent: "18" });
    expect(recent()).toEqual([]);
  });

  it("loads only the entries that make a place", async () => {
    await load({
      recent: [
        stoppedPlace(18),
        { recitationId: LISTEN_VOICE.MINSHAWI, surah: 36 },
        null,
        finishedPlace(67),
        { ...stoppedPlace(2), state: "lost" },
        { ...stoppedPlace(3), surah: 0 },
        { ...stoppedPlace(4), surah: 115 },
        { ...stoppedPlace(5), surah: 2.5 },
      ],
    });
    expect(recent()).toEqual([stoppedPlace(18), finishedPlace(67)]);
  });

  it("reads an unknown length as unknown, not as zero", async () => {
    await load({ recent: [{ ...stoppedPlace(18), duration: 0 }] });
    expect(recent()).toEqual([stoppedPlace(18, { duration: null })]);
  });
});
