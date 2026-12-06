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
jest.mock("@/stores/quran", () => {
  const state = {
    readAlong: true,
    readAlongGranularity: "word",
    currentVersion: "v2",
    setReadAlongWord: jest.fn(),
    setReadAlongVerse: jest.fn(),
  };
  return { useQuranStore: (pick: (s: typeof state) => unknown) => pick(state) };
});
jest.mock("@/services/quran-audio/quranReciterRegistry", () => ({
  quranReciterRegistry: {
    getRecitationById: async () => ({ id: "minshawi-murattal", granularity: "ayah" }),
  },
}));
jest.mock("@/services/quran-audio/quranAudioTimings", () => ({
  quranAudioTimings: {
    load: jest.fn(),
    isLoaded: () => true,
    ayahWordCount: () => 4,
    wordAt: jest.fn(() => 2),
    nextWordStartAfter: jest.fn(() => null),
  },
}));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAyahWordGlyphs: async () =>
      [1, 2, 3, 4].map((wordIndex) => ({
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
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
/* eslint-enable import/first */

const START = 100_000;
// The highlight leads the audio by this much clock time; see the hook.
const LEAD_MS = 110;

const wordAt = jest.mocked(quranAudioTimings.wordAt);
const nextWordStartAfter = jest.mocked(quranAudioTimings.nextWordStartAfter);

// The audio position, in milliseconds, the hook last looked a word up at.
const lastLookup = (): number => wordAt.mock.calls.at(-1)?.[3] ?? NaN;

const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => {});
};

// A progress report, as the player writes it on each engine event.
const report = (seconds: number, rate: number) =>
  act(() => useQuranAudioStore.getState().setProgress(seconds, 60, Date.now(), rate));

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  jest.clearAllMocks();
  nextWordStartAfter.mockImplementation(() => null);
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
    const asked = wordAt.mock.calls.length;

    await act(async () => {
      jest.advanceTimersByTime(600 / rate - 20);
    });
    expect(wordAt.mock.calls.length).toBe(asked);

    await act(async () => {
      jest.advanceTimersByTime(40);
    });
    expect(wordAt.mock.calls.length).toBe(asked + 1);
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
