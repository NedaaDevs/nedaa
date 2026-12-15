jest.mock("@/services/audio/audioEngine", () =>
  jest.requireActual("@/test-helpers/audioEngineFake")
);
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
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: { getSurahFilePath: () => null, getLocalPath: async () => null },
}));
jest.mock("@/stores/quranDownload", () => ({
  useQuranDownloadStore: { getState: () => ({ revision: 0 }) },
}));
jest.mock("@/stores/quran", () => ({ useQuranStore: { getState: () => ({}) } }));
// Al-Baqarah 286 ayahs, Al-Imran 200.
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getSurah: async (surah: number) => ({ ayahCount: ({ 2: 286, 3: 200 } as const)[surah] ?? 0 }),
  },
}));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: async () => ({ baseUrl: "https://cdn.test" }) },
}));
jest.mock("@/utils/network", () => ({ readOffline: jest.fn(async () => true) }));
jest.mock("@/services/quran-audio/playStats", () => ({ trackPlay: jest.fn() }));
jest.mock("@/utils/nowPlayingArtwork", () => ({ resolveNowPlayingArtwork: jest.fn() }));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => {
  const reader = {
    id: "minshawi-murattal",
    granularity: "ayah",
    style: "Murattal",
    basePath: "minshawi",
    fileFormat: "mp3",
  };
  return {
    quranReciterRegistry: {
      resolveListenRecitation: jest.fn(async () => ({ ...reader, granularity: "surah" })),
      getRecitationById: jest.fn(async () => reader),
      readerRecitations: jest.fn(async () => [reader]),
      reciterOf: jest.fn(async () => null),
      localizedName: jest.fn(() => ""),
    },
  };
});

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { AUDIO_CAUSE, AUDIO_REPEAT, AUDIO_STATE } from "@/constants/AudioEngine";
import { REPEAT_EACH, REPEAT_PASSAGE } from "@/constants/QuranRepeat";
import type { RepeatChoice } from "@/services/quran-audio/repeatPlan";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { audioEngineFake } from "@/test-helpers/audioEngineFake";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { usePlaybackTimerStore } from "@/stores/playbackTimer";
import {
  QURAN_GRANULARITY,
  QURAN_LISTEN_MODE,
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
} from "@/types/quran-audio";
/* eslint-enable import/first */

const store = () => useQuranAudioStore.getState();
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const files = () =>
  audioEngineFake
    .queue()
    ?.tracks.map((track) => track.url.replace("https://cdn.test/minshawi/", ""));
const repeatModes = () => audioEngineFake.commands.filter((c) => c.startsWith("repeat:"));

const choice = (over: Partial<RepeatChoice> = {}): RepeatChoice => ({
  from: { surah: 2, ayah: 255 },
  to: { surah: 2, ayah: 257 },
  each: REPEAT_EACH.ONCE,
  passage: REPEAT_PASSAGE.THREE,
  ...over,
});

// Plays the round through: each track sounds in turn after the first.
const playRound = (length: number) => {
  for (let i = 1; i < length; i++) audioEngineFake.track(i, AUDIO_CAUSE.END);
};
// The library loops the queue: its first track sounds again.
const wrap = () => audioEngineFake.track(0, AUDIO_CAUSE.REPEAT);

const startRepeat = async (over: Partial<RepeatChoice> = {}) => {
  await expect(quranAudioPlayer.playRepeat(choice(over))).resolves.toBe(true);
  audioEngineFake.track(0);
  audioEngineFake.state(AUDIO_STATE.PLAYING);
};

beforeEach(async () => {
  jest.clearAllMocks();
  audioEngineFake.reset();
  await quranAudioPlayer.stop();
  usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
  useQuranAudioStore.setState({ listenMode: QURAN_LISTEN_MODE.STOP, playbackRate: 1 });
});

describe("a repeat's queue", () => {
  it("holds one round, each ayah its times in a row, looped by the player", async () => {
    await startRepeat({ each: REPEAT_EACH.TWICE });

    expect(files()).toEqual([
      "2_255.mp3",
      "2_255.mp3",
      "2_256.mp3",
      "2_256.mp3",
      "2_257.mp3",
      "2_257.mp3",
    ]);
    expect(audioEngineFake.queue()?.repeat).toBe(AUDIO_REPEAT.QUEUE);
    expect(store().queue?.kind).toBe(QURAN_QUEUE_KIND.REPEAT);
    expect(store().repeat).toMatchObject({ round: 1, rounds: 3 });
  });

  it("runs across a surah's end", async () => {
    await startRepeat({ from: { surah: 2, ayah: 286 }, to: { surah: 3, ayah: 2 } });

    expect(files()).toEqual(["2_286.mp3", "3_1.mp3", "3_2.mp3"]);
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    expect([store().currentSurah, store().currentAyah]).toEqual([3, 1]);
  });

  it("plays a passage once with the loop off", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.ONCE });

    expect(audioEngineFake.queue()?.repeat).toBe(AUDIO_REPEAT.OFF);
    expect(store().repeat).toMatchObject({ round: 1, rounds: 1 });
  });

  it("is refused for a range that ends before it starts", async () => {
    await expect(
      quranAudioPlayer.playRepeat(
        choice({ from: { surah: 3, ayah: 1 }, to: { surah: 2, ayah: 5 } })
      )
    ).resolves.toBe(false);
    expect(audioEngineFake.queue()).toBeNull();
  });
});

describe("a repeat's rounds", () => {
  it("count on each loop, and the last round turns the loop off", async () => {
    await startRepeat();
    playRound(3);
    expect(store().repeat?.round).toBe(1);

    wrap();
    await settle();
    expect(store().repeat?.round).toBe(2);
    expect(repeatModes().at(-1)).toBe(`repeat:${AUDIO_REPEAT.QUEUE}`);

    playRound(3);
    wrap();
    await settle();
    expect(store().repeat?.round).toBe(3);
    expect(repeatModes().at(-1)).toBe(`repeat:${AUDIO_REPEAT.OFF}`);
  });

  it("end the session once the last round plays out", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.ONCE });
    playRound(3);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    await settle();

    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(store().repeat).toBeNull();
  });

  it("count a one-ayah round sounding again", async () => {
    await startRepeat({ to: { surah: 2, ayah: 255 } });
    wrap();
    wrap();
    await settle();

    expect(store().repeat?.round).toBe(3);
  });

  it("go on until stopped, with the loop on", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.UNTIL_STOP });
    for (let n = 0; n < 12; n++) {
      playRound(3);
      wrap();
    }
    await settle();

    expect(store().repeat).toMatchObject({ round: 13, rounds: null });
    expect(repeatModes().every((mode) => mode === `repeat:${AUDIO_REPEAT.QUEUE}`)).toBe(true);
  });

  it("keep the queue they started with, so a loop is never a new play", async () => {
    await startRepeat();
    const queue = store().queue;
    const loads = audioEngineFake.commands.filter((c) => c === "load").length;
    playRound(3);
    wrap();
    playRound(3);
    wrap();
    await settle();

    expect(store().queue).toBe(queue);
    expect(audioEngineFake.commands.filter((c) => c === "load")).toHaveLength(loads);
  });

  it("hold on a seek inside the round", async () => {
    await startRepeat();
    playRound(3);
    await quranAudioPlayer.seekTo(1);

    expect(store().repeat?.round).toBe(1);
    expect(audioEngineFake.commands).toContain("seek:1");
  });

  it("hold on a move from outside, as a headset's previous", async () => {
    await startRepeat();
    playRound(3);
    audioEngineFake.track(0, AUDIO_CAUSE.SKIP);

    expect(store().repeat?.round).toBe(1);
  });

  it("are forgotten by a stop", async () => {
    await startRepeat();
    wrap();
    await quranAudioPlayer.stop();

    expect(store().repeat).toBeNull();
    expect(store().queue).toBeNull();
  });

  it("are forgotten by a new play, which loops by the listen mode again", async () => {
    await startRepeat();
    await quranAudioPlayer.playAyah(2, 255);

    expect(store().repeat).toBeNull();
    expect(audioEngineFake.queue()?.repeat).toBe(AUDIO_REPEAT.OFF);
  });

  it("ignore the listen mode's repeat while a repeat plays", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.ONCE });
    await quranAudioPlayer.setListenMode(QURAN_LISTEN_MODE.REPEAT_SURAH);

    expect(repeatModes().at(-1)).toBe(`repeat:${AUDIO_REPEAT.OFF}`);
  });
});

describe("whether Repeat is offered", () => {
  it("is yes with a reciter that has a file per ayah", async () => {
    await expect(quranAudioPlayer.canRepeat()).resolves.toBe(true);
  });

  it("is no when only reciters with a file per surah are left", async () => {
    const surahVoice = { id: "zahrani", granularity: QURAN_GRANULARITY.SURAH };
    jest.mocked(quranReciterRegistry.getRecitationById).mockResolvedValueOnce(surahVoice as never);
    jest.mocked(quranReciterRegistry.readerRecitations).mockResolvedValueOnce([]);

    await expect(quranAudioPlayer.canRepeat()).resolves.toBe(false);
  });
});
