jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: async () => ({ baseUrl: "https://cdn.test" }) },
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => {
  const { timedRecitation } = jest.requireActual("@/test-helpers/quranTimings");
  return { quranReciterRegistry: { getRecitationById: async (id: string) => timedRecitation(id) } };
});

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { act, renderHook } from "@testing-library/react-native";

import { useEngineRecitationWord } from "@/components/quran/engine/useEngineRecitationWord";
import { RecitationFollowLevel } from "@/enums/quranReader";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { answerTimingsFetch } from "@/test-helpers/quranTimings";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";
/* eslint-enable import/first */

const START = 100_000;
const RECITATION = "engine-word-fixture";

const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => {});
};
const report = (seconds: number, rate: number) =>
  act(() => useQuranAudioStore.getState().setProgress(seconds, 60, Date.now(), rate));
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(async () => {
  jest.useFakeTimers({ now: START });
  answerTimingsFetch({
    "18:1": [
      [1, 0, 1000],
      [2, 1000, 2000],
      [3, 2000, 3000],
      [4, 3000, 6000],
    ],
  });
  useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD });
  useQuranAudioStore.getState().resetPlayback();
  useQuranAudioStore.setState({
    currentSurah: 18,
    currentAyah: 1,
    playerState: QURAN_PLAYER_STATE.PLAYING,
    queue: {
      kind: QURAN_QUEUE_KIND.AYAH,
      surah: 18,
      fromAyah: 1,
      toAyah: 1,
      recitationId: RECITATION,
    },
  });
});
afterEach(() => {
  jest.useRealTimers();
});

const mount = async () => {
  const hook = await renderHook(() => useEngineRecitationWord());
  await settle();
  return () => hook.result.current?.index;
};

describe("useEngineRecitationWord", () => {
  it("wakes at each word's start between reports", async () => {
    const word = await mount();
    await report(0.5, 1);
    expect(word()).toBe(1);

    // Word 2 starts 390 ms of audio after the led position.
    await wait(380);
    expect(word()).toBe(1);
    await wait(20);
    expect(word()).toBe(2);
  });

  it.each([
    [1, 2],
    [1.5, 3],
  ])("follows the audio at %s× between reports", async (rate, expected) => {
    const word = await mount();
    await report(1, rate);
    // At 1× the audio reaches 1.81 s; at 1.5× it reaches 2.215 s.
    await wait(700);
    expect(word()).toBe(expected);
  });

  it("follows a speed change from its first report", async () => {
    const word = await mount();
    await report(1, 1);
    await wait(500);
    await act(() => useQuranAudioStore.getState().setPlaybackRate(2));
    await wait(400);
    // 1.5 s at 1×, then 0.8 s at 2×.
    expect(word()).toBe(3);
  });

  it("starts again at word 1 when repeat plays the ayah again", async () => {
    const word = await mount();
    await report(3.5, 1);
    expect(word()).toBe(4);
    await wait(100);
    await report(0.6, 1);
    expect(word()).toBe(1);
  });

  describe("in a Repeat", () => {
    // Its own recitation, since the loader keeps each recitation's first map.
    const REPEATED = "engine-repeat-fixture";
    // Page 2 ends on 2:5 and page 3 opens on 2:6.
    const repeatOf = (surah: number, fromAyah: number, toAyah: number) =>
      act(() =>
        useQuranAudioStore.setState({
          currentSurah: surah,
          currentAyah: fromAyah,
          queue: {
            kind: QURAN_QUEUE_KIND.REPEAT,
            surah,
            fromAyah,
            toAyah,
            recitationId: REPEATED,
          },
        })
      );
    const recited = (hook: { current: ReturnType<typeof useEngineRecitationWord> }) =>
      hook.current && `${hook.current.ayah.surah}:${hook.current.ayah.ayah}:${hook.current.index}`;

    beforeEach(() => {
      answerTimingsFetch({
        "2:5": [
          [1, 0, 1000],
          [2, 1000, 2000],
          [3, 2000, 6000],
        ],
        "2:6": [
          [1, 0, 1000],
          [2, 1000, 4000],
        ],
      });
    });

    it("starts each round of an ayah at its first word", async () => {
      await repeatOf(2, 5, 5);
      const hook = (await renderHook(() => useEngineRecitationWord())).result;
      await settle();
      // Round 1 waits out the file's lead-in; later rounds light word 1 at once.
      for (let round = 1; round <= 3; round++) {
        await report(round === 1 ? 0.5 : 0, 1);
        expect(recited(hook)).toBe("2:5:1");
        await wait(100);
        await report(5.5, 1);
        expect(recited(hook)).toBe("2:5:3");
        await wait(100);
      }
    });

    it("starts the passage's next round at its first word, on the page before", async () => {
      await repeatOf(2, 5, 6);
      const hook = (await renderHook(() => useEngineRecitationWord())).result;
      await settle();
      await report(0.5, 1);
      expect(recited(hook)).toBe("2:5:1");
      await act(() => useQuranAudioStore.getState().setCurrentAyah(2, 6));
      await wait(100);
      await report(3.5, 1);
      expect(recited(hook)).toBe("2:6:2");

      // Round 2 goes back a page; its file's lead-in marks the verse.
      await wait(100);
      await act(() => useQuranAudioStore.getState().setCurrentAyah(2, 5));
      expect(recited(hook)).toBeNull();
      await wait(100);
      await report(0, 1);
      expect(recited(hook)).toBeNull();
      await wait(500);
      await report(0.5, 1);
      expect(recited(hook)).toBe("2:5:1");
    });
  });

  it("holds the word through a pause", async () => {
    const word = await mount();
    await report(1.5, 1);
    await act(() => useQuranAudioStore.getState().setPlayerState(QURAN_PLAYER_STATE.PAUSED));
    await wait(5_000);
    expect(word()).toBe(2);
  });

  it("has no word outside word follow", async () => {
    const word = await mount();
    await report(1.5, 1);
    await act(() => useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.VERSE }));
    await settle();
    expect(word()).toBeUndefined();

    // Word follow again marks the word at the current position.
    await act(() => useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD }));
    await settle();
    expect(word()).toBe(2);
    await wait(100);
    await report(2.5, 1);
    expect(word()).toBe(3);
  });
});
