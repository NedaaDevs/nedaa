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

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { act, renderHook } from "@testing-library/react-native";

import {
  useEngineRecitationWord,
  useRecitedWordOn,
} from "@/components/quran/engine/useEngineRecitationWord";
import { REPEAT_EACH, REPEAT_PASSAGE } from "@/constants/QuranRepeat";
import { RecitationFollowLevel } from "@/enums/quranReader";
import { CROSSED_WORD_MS, HIGHLIGHT_LEAD_MS } from "@/services/quran-audio/readAlongTrack";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { answerTimingsFetch } from "@/test-helpers/quranTimings";
import {
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
  type AyahSegmentMap,
  type QuranQueueDescriptor,
} from "@/types/quran-audio";
/* eslint-enable import/first */

const START = 100_000;
const RECITATION = "engine-word-fixture";

const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => {});
};
const report = (seconds: number, rate: number) =>
  act(() => useQuranAudioStore.getState().setProgress(seconds, 60, Date.now(), rate));
const seek = (seconds: number) =>
  act(() => useQuranAudioStore.getState().setProgress(seconds, 60, Date.now(), 1, true));
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(async () => {
  jest.useFakeTimers({ now: START });
  // Each fixture ayah leaves a gap after word 1: a gap-free ayah keeps the verse mark.
  answerTimingsFetch({
    "18:1": [
      [1, 0, 950],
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

    // Word 2 starts at 1000 ms of audio, ahead of the led position.
    const untilWord2 = 1000 - 500 - HIGHLIGHT_LEAD_MS;
    await wait(untilWord2 - 10);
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
          [1, 0, 950],
          [2, 1000, 2000],
          [3, 2000, 6000],
        ],
        "2:6": [
          [1, 0, 950],
          [2, 1000, 4000],
        ],
        "2:7": [
          [1, 0, 750],
          [2, 800, 1500],
        ],
      });
    });

    it("restarts a short ayah when the repeat round changes", async () => {
      await repeatOf(2, 7, 7);
      const ayah = { surah: 2, ayah: 7 };
      const choice = {
        from: ayah,
        to: ayah,
        each: REPEAT_EACH.ONCE,
        passage: REPEAT_PASSAGE.THREE,
      };
      await act(() => useQuranAudioStore.getState().setRepeat({ choice, round: 1, rounds: 3 }));
      const word = await mount();
      await report(1.4, 1);
      expect(word()).toBe(2);
      await wait(100);

      await act(() => useQuranAudioStore.getState().setRepeat({ choice, round: 2, rounds: 3 }));
      await report(0.5, 1);
      expect(word()).toBe(1);
    });

    it("gives the word only to the page that prints its ayah", async () => {
      await repeatOf(2, 5, 6);
      const wordOn = (await renderHook(() => useRecitedWordOn())).result;
      await settle();
      await report(0.5, 1);
      expect(wordOn.current(2)).toEqual({ ayah: { surah: 2, ayah: 5 }, index: 1 });
      expect(wordOn.current(1)).toBeNull();
      expect(wordOn.current(3)).toBeNull();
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
        // Word 2 was recited between the two reports.
        await report(5.5, 1);
        expect(recited(hook)).toBe("2:5:2");
        await wait(CROSSED_WORD_MS);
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
      expect(recited(hook)).toBe("2:6:1");
      await wait(CROSSED_WORD_MS);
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

  it("lights each word a stalled clock crossed, in order", async () => {
    const word = await mount();
    await report(0.5, 1);
    expect(word()).toBe(1);

    // The JS thread is blocked past word 2: no wake fires until the next report.
    await act(() => jest.setSystemTime(Date.now() + 2000));
    await report(2.5, 1);
    expect(word()).toBe(2);
    await wait(CROSSED_WORD_MS);
    expect(word()).toBe(3);
  });

  it("keeps a walked word lit through a report inside its frames", async () => {
    const word = await mount();
    await report(0.5, 1);
    await act(() => jest.setSystemTime(Date.now() + 2000));
    await report(2.5, 1);
    expect(word()).toBe(2);

    await wait(4);
    await report(2.51, 1);
    expect(word()).toBe(2);
    await wait(CROSSED_WORD_MS - 4);
    expect(word()).toBe(3);
  });

  it("lights the due word when a pause stops a walk, and resumes from it", async () => {
    const word = await mount();
    await report(0.5, 1);
    await act(() => jest.setSystemTime(Date.now() + 3000));
    await report(3.5, 1);
    expect(word()).toBe(2);

    await act(() => useQuranAudioStore.getState().setPlayerState(QURAN_PLAYER_STATE.PAUSED));
    expect(word()).toBe(4);
    await wait(5_000);
    expect(word()).toBe(4);

    // A resume restarts the clock at the paused position, as the player does.
    await act(() =>
      useQuranAudioStore.setState({
        playerState: QURAN_PLAYER_STATE.PLAYING,
        positionUpdatedAt: Date.now(),
      })
    );
    expect(word()).toBe(4);
    await wait(CROSSED_WORD_MS);
    expect(word()).toBe(4);
  });

  it("goes straight to the word after a forward seek", async () => {
    const word = await mount();
    await report(0.5, 1);
    expect(word()).toBe(1);
    await wait(100);
    await seek(3.5);
    expect(word()).toBe(4);
  });

  describe("on a first play", () => {
    // Each its own recitation, since the loader keeps each recitation's first map.
    const WARMED = "engine-warm-fixture";
    const LATE = "engine-late-fixture";
    const MAP: AyahSegmentMap = {
      "18:1": [
        [1, 0, 950],
        [2, 1000, 2000],
        [3, 2000, 3000],
        [4, 3000, 6000],
      ],
    };
    const play = (recitationId: string) =>
      act(() => {
        const queue: QuranQueueDescriptor = {
          kind: QURAN_QUEUE_KIND.AYAH,
          surah: 18,
          fromAyah: 1,
          toAyah: 1,
          recitationId,
        };
        useQuranAudioStore.setState({ queue, currentSurah: 18, currentAyah: 1 });
      });
    const openReader = async (recitationId: string) => {
      useQuranAudioStore.setState({ queue: null, readerRecitationId: recitationId });
      return mount();
    };

    it("fetches the word timings before the recitation plays", async () => {
      await openReader(WARMED);
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining(`${WARMED}.json`),
        expect.anything()
      );
    });

    it("lights the ayah's first words when its timings arrive mid-ayah", async () => {
      let answer = () => {};
      const answered = new Promise((resolve) => {
        answer = () => resolve({ ok: true, status: 200, json: async () => MAP });
      });
      global.fetch = jest.fn().mockReturnValue(answered);
      const word = await openReader(LATE);
      await play(LATE);
      for (const at of [0.5, 1.5, 2.5]) {
        await report(at, 1);
        expect(word()).toBeUndefined();
        if (at < 2.5) await wait(1000);
      }

      await act(async () => answer());
      await settle();
      expect(word()).toBe(1);
      await wait(CROSSED_WORD_MS);
      expect(word()).toBe(2);
      await wait(CROSSED_WORD_MS);
      expect(word()).toBe(3);
    });
  });

  it("uses saved progress when word follow is enabled while paused", async () => {
    await act(() => useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.VERSE }));
    await report(2.5, 1);
    await act(() => useQuranAudioStore.getState().setPlayerState(QURAN_PLAYER_STATE.PAUSED));
    await wait(500);

    const word = await mount();
    await act(() => useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD }));
    await settle();

    expect(word()).toBe(3);
  });

  it("ignores saved progress from a previous ayah when word follow is enabled", async () => {
    await act(() => useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.VERSE }));
    await report(3.5, 1);
    await act(() => useQuranAudioStore.getState().setCurrentAyah(18, 2));
    await act(() => useQuranAudioStore.getState().setCurrentAyah(18, 1));

    const word = await mount();
    await act(() => useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD }));
    await settle();

    expect(word()).toBeUndefined();
  });

  it("follows a paused seek published in the same millisecond", async () => {
    const word = await mount();
    await report(1.5, 1);
    await act(() => useQuranAudioStore.getState().setPlayerState(QURAN_PLAYER_STATE.PAUSED));
    expect(word()).toBe(2);

    await seek(3.5);
    await wait(5_000);

    expect(word()).toBe(4);
  });

  it.each([3.5, 5.5])(
    "follows a backward seek from %ss and suppresses late reports",
    async (from) => {
      const word = await mount();
      await report(from, 1);
      expect(word()).toBe(4);
      await wait(100);

      await seek(2.5);
      expect(word()).toBe(3);
      await wait(100);
      await report(1.6, 1);
      expect(word()).toBe(3);
    }
  );

  it("starts unlit when the same ayah is played again at once", async () => {
    const word = await mount();
    await report(1.2, 1);
    expect(word()).toBe(2);

    const { queue, setQueue } = useQuranAudioStore.getState();
    await act(() => setQueue(queue && { ...queue }));
    expect(word()).toBeUndefined();
    await wait(100);
    await report(0.6, 1);
    expect(word()).toBe(1);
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
