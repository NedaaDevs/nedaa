jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));
const mockLog = { i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() };
// The hook makes its logger at import, before `mockLog` exists: read it per call.
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({
      i: (...args: unknown[]) => mockLog.i(...args),
      w: (...args: unknown[]) => mockLog.w(...args),
      e: (...args: unknown[]) => mockLog.e(...args),
      d: (...args: unknown[]) => mockLog.d(...args),
    }),
  },
}));
// The ayah's word numbers that have a glyph.
let mockGlyphWords = [1, 2, 3, 4];
const mockQuranState = {
  readAlong: true,
  readAlongGranularity: "word",
  currentVersion: "v2",
  setReadAlongWord: jest.fn(),
  setReadAlongVerse: jest.fn(),
};
jest.mock("@/stores/quran", () => ({
  useQuranStore: (pick: (s: typeof mockQuranState) => unknown) => pick(mockQuranState),
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: async () => ({ baseUrl: "https://cdn.test" }) },
}));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    // An unmeasured recitation: its timings are read as published.
    getRecitationById: async () => ({ id: "read-along-fixture", granularity: "ayah" }),
  },
}));
jest.mock("@/services/quran-audio/quranAudioTimings", () => ({
  quranAudioTimings: {
    load: jest.fn(),
    isLoaded: jest.fn(() => true),
    hasTimeline: jest.fn(() => true),
    occurrenceAt: jest.fn(() => ({ index: 1, word: 2 })),
    nextWordStartAfter: jest.fn(() => null),
  },
}));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAyahWordGlyphs: async () =>
      mockGlyphWords.map((wordIndex) => ({
        wordIndex,
        page: 1,
        line: 1,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
      })),
  },
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { act, renderHook } from "@testing-library/react-native";

import { useReadAlongWord } from "@/hooks/useReadAlongWord";
import { quranAudioTimings } from "@/services/quran-audio/quranAudioTimings";
import { FIRST_WORD_LEAD_IN_MS, HIGHLIGHT_LEAD_MS } from "@/services/quran-audio/readAlongTrack";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { answerTimingsFetch, timedRecitation } from "@/test-helpers/quranTimings";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
/* eslint-enable import/first */

const START = 100_000;
// The highlight leads the audio by this much clock time; see the track.
const LEAD_MS = HIGHLIGHT_LEAD_MS;

const occurrenceAt = jest.mocked(quranAudioTimings.occurrenceAt);
const nextWordStartAfter = jest.mocked(quranAudioTimings.nextWordStartAfter);

// The audio position, in milliseconds, the hook last looked a word up at.
const lastLookup = (): number => occurrenceAt.mock.calls.at(-1)?.[3] ?? NaN;

const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => {});
};

// A progress report, as the player writes it on each engine event.
const report = (seconds: number, rate: number) =>
  act(() => useQuranAudioStore.getState().setProgress(seconds, 60, Date.now(), rate));

const hasTimeline = jest.mocked(quranAudioTimings.hasTimeline);
const isLoaded = jest.mocked(quranAudioTimings.isLoaded);
// The word numbers the hook published, in order.
const published = () =>
  mockQuranState.setReadAlongWord.mock.calls.map(([word]) => word?.wordIndex ?? null);

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  jest.clearAllMocks();
  mockGlyphWords = [1, 2, 3, 4];
  nextWordStartAfter.mockImplementation(() => null);
  occurrenceAt.mockImplementation(() => ({ index: 1, word: 2 }));
  hasTimeline.mockImplementation(() => true);
  isLoaded.mockImplementation(() => true);
  useQuranAudioStore.setState({
    currentSurah: 18,
    currentAyah: 1,
    queue: null,
    playerState: QURAN_PLAYER_STATE.PLAYING,
    position: 0,
    positionUpdatedAt: 0,
  });
});
afterEach(() => {
  jest.useRealTimers();
});

describe("useReadAlongWord at a speed", () => {
  it.each([0.75, 1.5])("follows the audio at %s× between reports", async (rate) => {
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(10, rate);

    await act(async () => {
      jest.advanceTimersByTime(2_000);
    });

    expect(lastLookup()).toBeCloseTo(10_000 + rate * (2_000 + LEAD_MS));
  });

  it.each([0.75, 1.5])("wakes at the next word's start at %s×", async (rate) => {
    await renderHook(() => useReadAlongWord());
    await settle();
    // The next word starts 600 ms of audio after the lookup.
    nextWordStartAfter.mockImplementation((_id, _surah, _ayah, pos) => pos + 600);
    await report(10, rate);
    const asked = occurrenceAt.mock.calls.length;

    await act(async () => {
      jest.advanceTimersByTime(600 / rate - 20);
    });
    expect(occurrenceAt.mock.calls.length).toBe(asked);

    await act(async () => {
      jest.advanceTimersByTime(40);
    });
    expect(occurrenceAt.mock.calls.length).toBe(asked + 1);
  });

  it("keeps a late report's correction across a speed change", async () => {
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(10, 1);
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    // Arrives late: the audio is already at 11 s, not 10.5 s.
    await report(10.5, 1);
    await act(async () => {
      jest.advanceTimersByTime(500);
    });

    // At 11.5 s by the best estimate; the store rebases its latest report to 11 s.
    await act(() => useQuranAudioStore.getState().setPlaybackRate(1.5));
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });

    expect(lastLookup()).toBeCloseTo(11_500 + 1.5 * (1_000 + LEAD_MS));
  });

  it("follows a new speed from its first report", async () => {
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(10, 1.5);
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });

    // At 0.75 the audio is at 11.5 s, below what 1.5 would have reached.
    await report(11.5, 0.75);
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });

    expect(lastLookup()).toBeCloseTo(11_500 + 0.75 * (1_000 + LEAD_MS));
  });
});

describe("useReadAlongWord publishing", () => {
  // Answers each lookup with the word recited at that audio position.
  const recite = (words: [fromMs: number, word: number][]) =>
    occurrenceAt.mockImplementation((_id, _surah, _ayah, pos) => {
      const index = words.findLastIndex(([from]) => pos >= from);
      return index < 0 ? null : { index, word: words[index][1] };
    });
  const reportLater = async (seconds: number) => {
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    await report(seconds, 1);
  };

  it("follows an explicit backward seek within a playing ayah", async () => {
    recite([
      [0, 1],
      [3000, 2],
      [6000, 3],
    ]);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(6.5, 1);
    await act(async () => {
      useQuranAudioStore.getState().setProgress(3.5, 60, Date.now(), 1, true);
    });

    expect(published().slice(-2)).toEqual([3, 2]);
  });

  it("publishes each new word's glyph once", async () => {
    recite([
      [0, 1],
      [1000, 2],
    ]);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(0.5, 1);
    await reportLater(0.6);
    await reportLater(1.5);

    expect(published()).toEqual([null, 1, 2]);
    expect(mockQuranState.setReadAlongWord).toHaveBeenLastCalledWith(
      expect.objectContaining({ surah: 18, ayah: 1, wordIndex: 2, page: 1, line: 1 })
    );
  });

  it("holds word 1 through its lead-in", async () => {
    recite([[0, 1]]);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(0.2, 1);
    expect(published()).toEqual([null]);
    await reportLater(FIRST_WORD_LEAD_IN_MS / 1000);
    expect(published()).toEqual([null, 1]);
  });

  it("holds the last word through the timings' tail", async () => {
    recite([
      [1000, 3],
      [3000, 4],
      [4000, 5],
    ]);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(3.5, 1);
    await reportLater(4.5);

    expect(published()).toEqual([null, 4]);
    expect(mockLog.i).toHaveBeenCalledWith("Word", "18:1 tail segment w5 > 4 — holding last");
  });

  it("holds the lit word over a timed word with no glyph", async () => {
    mockGlyphWords = [1, 3, 4];
    recite([
      [0, 1],
      [1000, 2],
    ]);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(0.6, 1);
    await reportLater(1.5);

    expect(published()).toEqual([null, 1]);
    expect(mockLog.i).toHaveBeenCalledWith("Word", "18:1 word 2 has no glyph — holding");
  });

  it("starts again on a repeat replay and holds a later backward jump", async () => {
    recite([
      [0, 1],
      [1000, 2],
      [2000, 3],
      [4000, 4],
    ]);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(2.5, 1);
    await reportLater(0.4);
    await reportLater(4.5);
    // Back to 2.1 s: past the replay window, so word 4 holds.
    await reportLater(2.1);

    expect(published()).toEqual([null, 3, 1, 4]);
  });

  it("tints the verse where loaded timings hold no words", async () => {
    hasTimeline.mockImplementation(() => false);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(1, 1);

    expect(mockQuranState.setReadAlongVerse).toHaveBeenLastCalledWith(true);
    expect(published()).toEqual([null, null]);
  });

  it("tints nothing while the timings load", async () => {
    hasTimeline.mockImplementation(() => false);
    isLoaded.mockImplementation(() => false);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(1, 1);

    expect(mockQuranState.setReadAlongVerse).not.toHaveBeenCalledWith(true);
    expect(published()).toEqual([null]);
  });

  it("holds the lit word while paused", async () => {
    recite([
      [0, 1],
      [1000, 2],
    ]);
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(1.5, 1);
    await act(() => useQuranAudioStore.getState().setPlayerState(QURAN_PLAYER_STATE.PAUSED));
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });

    expect(published().at(-1)).toBe(2);
  });
});

describe("useReadAlongWord on loaded timings", () => {
  const { quranAudioTimings: real } = jest.requireActual<
    typeof import("@/services/quran-audio/quranAudioTimings")
  >("@/services/quran-audio/quranAudioTimings");

  beforeAll(async () => {
    answerTimingsFetch({
      "18:1": [
        [1, 0, 950],
        [2, 1000, 2000],
        [3, 2000, 3000],
        [4, 3000, 6000],
      ],
    });
    await real.load(timedRecitation("read-along-fixture"));
  });
  beforeEach(() => {
    occurrenceAt.mockImplementation(real.occurrenceAt);
    nextWordStartAfter.mockImplementation(real.nextWordStartAfter);
    hasTimeline.mockImplementation(real.hasTimeline);
    isLoaded.mockImplementation(real.isLoaded);
  });

  it("goes straight to the word a late report lands in", async () => {
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(0.6, 1);
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    // Words 2 and 3 were recited between the two reports.
    await report(3.5, 1);
    await act(async () => {
      jest.advanceTimersByTime(500);
    });

    expect(published()).toEqual([null, 1, 4]);
  });

  it("wakes at word 2's start through word 1's lead-in", async () => {
    await renderHook(() => useReadAlongWord());
    await settle();
    await report(0.1, 1);
    const asked = occurrenceAt.mock.calls.length;

    // The lead-in ends 240 ms of audio after the led position; word 2 starts at 1 s.
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
    expect(occurrenceAt.mock.calls.length).toBe(asked);
  });
});
