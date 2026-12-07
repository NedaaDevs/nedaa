jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { LISTEN_PLACE } from "@/constants/QuranListen";
import { finishedPlace, LISTEN_VOICE, listenVoice, stoppedPlace } from "@/test-helpers/listenPlace";
import { LIBRARY_HOLD, listenLibrary, type LibraryContext } from "@/utils/quranListenLibrary";
/* eslint-enable import/first */

const MINSHAWI = listenVoice(LISTEN_VOICE.MINSHAWI);
const HUSARY = listenVoice(LISTEN_VOICE.HUSARY);
const KAHF = { recitationId: LISTEN_VOICE.MINSHAWI, surah: 18 };
const YASIN = { recitationId: LISTEN_VOICE.MINSHAWI, surah: 36 };

const online: LibraryContext = {
  voices: { [LISTEN_VOICE.MINSHAWI]: MINSHAWI, [LISTEN_VOICE.HUSARY]: HUSARY },
  failed: {},
  offline: false,
  savedHere: () => false,
};

describe("the saved and recent surahs", () => {
  it("plays a recent surah from where it stopped, or from the start once finished", () => {
    const { recent } = listenLibrary(
      [stoppedPlace(18, { position: 760 }), finishedPlace(36)],
      [],
      online
    );

    expect(recent).toEqual([
      expect.objectContaining({ ...KAHF, position: 760, finished: false, voice: MINSHAWI }),
      expect.objectContaining({ ...YASIN, position: null, finished: true }),
    ]);
  });

  it("plays from the start a surah that stopped in its first seconds", () => {
    const early = stoppedPlace(18, { position: LISTEN_PLACE.MIN_POSITION - 1 });
    expect(listenLibrary([early], [], online).recent[0].position).toBeNull();
  });

  it("plays a saved surah from where its own voice stopped", () => {
    const { later } = listenLibrary(
      [
        stoppedPlace(18, { recitationId: LISTEN_VOICE.HUSARY, position: 300 }),
        stoppedPlace(18, { position: 760 }),
      ],
      [KAHF, { ...KAHF, recitationId: LISTEN_VOICE.HUSARY }, YASIN],
      online
    );

    expect(later.map((e) => [e.recitationId, e.surah, e.position])).toEqual([
      [LISTEN_VOICE.MINSHAWI, 18, 760],
      [LISTEN_VOICE.HUSARY, 18, 300],
      [LISTEN_VOICE.MINSHAWI, 36, null],
    ]);
  });

  it("plays a saved surah from the start once its voice finished it", () => {
    const { later } = listenLibrary([finishedPlace(18)], [KAHF], online);
    expect(later[0]).toEqual(expect.objectContaining({ position: null, finished: false }));
  });

  it("waits while a voice is unread, leaving its surahs out until then", () => {
    const voices = { [LISTEN_VOICE.HUSARY]: HUSARY };
    const library = listenLibrary([stoppedPlace(18)], [KAHF], { ...online, voices });

    expect(library).toEqual({ later: [], recent: [], loading: true });
  });

  it("keeps a surah whose voice the catalogue no longer lists, held as gone", () => {
    const voices = { [LISTEN_VOICE.MINSHAWI]: null };
    const { later, loading } = listenLibrary([], [KAHF], { ...online, voices });

    expect(loading).toBe(false);
    expect(later).toEqual([
      expect.objectContaining({ ...KAHF, voice: null, hold: LIBRARY_HOLD.VOICE_GONE }),
    ]);
  });

  it("keeps a surah whose voice could not be read, held for a connection", () => {
    const voices = { [LISTEN_VOICE.MINSHAWI]: null };
    const failed = { [LISTEN_VOICE.MINSHAWI]: true as const };
    const { recent } = listenLibrary([finishedPlace(18)], [], { ...online, voices, failed });

    expect(recent).toEqual([
      expect.objectContaining({ ...KAHF, voice: null, hold: LIBRARY_HOLD.CONNECTION }),
    ]);
  });

  // A stored id is data: it never reaches a member such as `constructor`.
  it.each(["constructor", "__proto__"])("waits for a voice whose id is %s", (recitationId) => {
    expect(listenLibrary([], [{ recitationId, surah: 18 }], online)).toEqual({
      later: [],
      recent: [],
      loading: true,
    });
  });

  it.each(["constructor", "__proto__"])("holds as gone a voice %s, once read", (recitationId) => {
    const voices = Object.fromEntries([[recitationId, null]]);
    const { later, loading } = listenLibrary([], [{ recitationId, surah: 18 }], {
      ...online,
      voices,
    });
    expect(loading).toBe(false);
    expect(later).toEqual([
      expect.objectContaining({ voice: null, hold: LIBRARY_HOLD.VOICE_GONE }),
    ]);
  });

  it("marks offline the surahs that are not on the device", () => {
    const savedHere = jest.fn((_recitation, surah: number) => surah === 36);
    const { later } = listenLibrary([], [KAHF, YASIN], { ...online, offline: true, savedHere });

    expect(later.map((e) => e.hold)).toEqual([LIBRARY_HOLD.CONNECTION, null]);
    expect(savedHere).toHaveBeenCalledWith(MINSHAWI.recitation, 18);
  });

  it("offers every surah while online", () => {
    const { later } = listenLibrary([], [KAHF, YASIN], online);
    expect(later.map((e) => e.hold)).toEqual([null, null]);
  });
});
