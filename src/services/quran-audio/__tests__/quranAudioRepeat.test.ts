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
import { TIMER_ITEM } from "@/constants/AudioPlayer";
import { QURAN_HEARD, QURAN_PLAY_ERROR } from "@/constants/QuranListen";
import {
  REPEAT_CARRY,
  REPEAT_EACH,
  REPEAT_LISTED_TRACKS_MAX,
  REPEAT_PASSAGE,
} from "@/constants/QuranRepeat";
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
  type QuranQueueKind,
} from "@/types/quran-audio";
import { localizedSurahName } from "@/utils/surahName";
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
const loads = () => audioEngineFake.commands.filter((c) => c === "load").length;
// Al-Baqarah 286 ayahs, Al-Imran 200, as the reader's atlas counts them.
const ayahsIn = (surah: number) => (({ 2: 286, 3: 200 }) as Record<number, number>)[surah] ?? 0;

const choice = (over: Partial<RepeatChoice> = {}): RepeatChoice => ({
  from: { surah: 2, ayah: 255 },
  to: { surah: 2, ayah: 257 },
  each: REPEAT_EACH.ONCE,
  passage: REPEAT_PASSAGE.THREE,
  ...over,
});

// The clock the player reads, moved on by hand.
let now = 0;
jest.spyOn(Date, "now").mockImplementation(() => now);
const pass = (seconds: number) => {
  now += seconds * 1000;
};

// The queue's tracks sound in turn, from `from` up to `to`, each played out.
const playOn = (from: number, to: number) => {
  for (let i = from; i <= to; i++) {
    pass(1);
    audioEngineFake.track(i, AUDIO_CAUSE.END);
  }
};
// The library loops the queue: its first track sounds again.
const wrap = () => {
  pass(1);
  audioEngineFake.track(0, AUDIO_CAUSE.REPEAT);
};
// The sounding track reaches its end, or stays well short of it.
const reachEnd = () => audioEngineFake.progress(10, 10);
const midTrack = () => audioEngineFake.progress(2, 10);

const startRepeat = async (over: Partial<RepeatChoice> = {}) => {
  await expect(quranAudioPlayer.playRepeat(choice(over), ayahsIn)).resolves.toBe(true);
  audioEngineFake.track(0);
  audioEngineFake.state(AUDIO_STATE.PLAYING);
};

// The reader's reciter has surah files only, for the next lookup.
const surahReciterOnly = async () => {
  const reader = await quranReciterRegistry.getRecitationById("minshawi-murattal");
  const surahVoice = reader && { ...reader, granularity: QURAN_GRANULARITY.SURAH };
  jest.mocked(quranReciterRegistry.getRecitationById).mockResolvedValueOnce(surahVoice);
  jest.mocked(quranReciterRegistry.readerRecitations).mockResolvedValueOnce([]);
};

beforeEach(async () => {
  jest.clearAllMocks();
  audioEngineFake.reset();
  await quranAudioPlayer.stop();
  usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
  useQuranAudioStore.setState({ listenMode: QURAN_LISTEN_MODE.STOP, playbackRate: 1 });
});

describe("a repeat's queue", () => {
  it("lists every round, each ayah its times in a row, with the loop off", async () => {
    await startRepeat({ each: REPEAT_EACH.TWICE });

    const round = ["2_255.mp3", "2_255.mp3", "2_256.mp3", "2_256.mp3", "2_257.mp3", "2_257.mp3"];
    expect(files()).toEqual([...round, ...round, ...round]);
    expect(audioEngineFake.queue()?.repeat).toBe(AUDIO_REPEAT.OFF);
    expect(store().queue?.kind).toBe(QURAN_QUEUE_KIND.REPEAT);
    expect(store().repeat).toMatchObject({ round: 1, rounds: 3 });
  });

  it("runs across a surah's end, each track titled by its own surah", async () => {
    await startRepeat({ from: { surah: 2, ayah: 286 }, to: { surah: 3, ayah: 2 } });

    expect(files()?.slice(0, 3)).toEqual(["2_286.mp3", "3_1.mp3", "3_2.mp3"]);
    const titles = audioEngineFake
      .queue()
      ?.tracks.slice(0, 3)
      .map((track) => track.title);
    expect(titles).toEqual([localizedSurahName(2), localizedSurahName(3), localizedSurahName(3)]);
    expect(store().queue).toMatchObject({ surah: 2, fromAyah: 286, toSurah: 3, toAyah: 2 });
    pass(1);
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    expect([store().currentSurah, store().currentAyah]).toEqual([3, 1]);
  });

  it("plays a passage once with the loop off", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.ONCE });

    expect(files()).toHaveLength(3);
    expect(audioEngineFake.queue()?.repeat).toBe(AUDIO_REPEAT.OFF);
    expect(store().repeat).toMatchObject({ round: 1, rounds: 1 });
  });

  it("lists rounds up to the cap, and past it loops one round", async () => {
    const at = REPEAT_LISTED_TRACKS_MAX / REPEAT_EACH.FIVE;
    await startRepeat({
      from: { surah: 2, ayah: 1 },
      to: { surah: 2, ayah: at },
      each: REPEAT_EACH.FIVE,
      passage: REPEAT_PASSAGE.ONCE,
    });
    expect(files()).toHaveLength(REPEAT_LISTED_TRACKS_MAX);
    expect(audioEngineFake.queue()?.repeat).toBe(AUDIO_REPEAT.OFF);

    await startRepeat({ from: { surah: 2, ayah: 1 }, to: { surah: 2, ayah: 34 } });
    expect(files()).toHaveLength(34);
    expect(audioEngineFake.queue()?.repeat).toBe(AUDIO_REPEAT.QUEUE);
  });

  it("is refused for a range that ends before it starts", async () => {
    await expect(
      quranAudioPlayer.playRepeat(
        choice({ from: { surah: 3, ayah: 1 }, to: { surah: 2, ayah: 5 } }),
        ayahsIn
      )
    ).resolves.toBe(false);
    expect(audioEngineFake.queue()).toBeNull();
  });

  it("is refused by a surah-only reciter before anything that plays stops", async () => {
    await quranAudioPlayer.playAyah(2, 1);
    audioEngineFake.track(0);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    const queue = store().queue;
    const sent = audioEngineFake.commands.length;
    await surahReciterOnly();

    await expect(quranAudioPlayer.playRepeat(choice(), ayahsIn)).resolves.toBe(false);
    expect(audioEngineFake.commands.slice(sent)).toEqual([]);
    expect(store().queue).toBe(queue);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.PLAYING);
  });
});

describe("a listed repeat's rounds", () => {
  it("follow the track that sounds", async () => {
    await startRepeat();
    playOn(1, 2);
    expect(store().repeat?.round).toBe(1);
    playOn(3, 3);
    expect(store().repeat?.round).toBe(2);
    playOn(4, 6);
    expect(store().repeat?.round).toBe(3);
    expect(repeatModes().every((mode) => mode === `repeat:${AUDIO_REPEAT.OFF}`)).toBe(true);
  });

  it("count a round whose first report never came", async () => {
    await startRepeat();
    playOn(1, 2);
    pass(1);
    audioEngineFake.track(4, AUDIO_CAUSE.END);

    expect(store().repeat?.round).toBe(2);
  });

  it("count a doubled report once", async () => {
    await startRepeat();
    playOn(1, 3);
    audioEngineFake.track(3, AUDIO_CAUSE.REPEAT);
    audioEngineFake.track(3, AUDIO_CAUSE.END);

    expect(store().repeat?.round).toBe(2);
    await settle();
    expect(store().playError).toBeNull();
  });

  it("play one ayah its three times and end, whatever the reports", async () => {
    await startRepeat({ to: { surah: 2, ayah: 255 } });
    expect(files()).toEqual(["2_255.mp3", "2_255.mp3", "2_255.mp3"]);
    pass(1);
    audioEngineFake.track(0, AUDIO_CAUSE.REPEAT);
    expect(store().repeat?.round).toBe(1);
    pass(1);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    expect(store().repeat?.round).toBe(3);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    await settle();

    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(repeatModes().every((mode) => mode === `repeat:${AUDIO_REPEAT.OFF}`)).toBe(true);
  });

  it("end the session once the last round plays out", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.ONCE });
    playOn(1, 2);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    await settle();

    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(store().repeat).toBeNull();
  });

  it("hold through an error mid-round, on the same queue", async () => {
    await startRepeat();
    playOn(1, 4);
    const queued = loads();
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    pass(1);
    audioEngineFake.track(6, AUDIO_CAUSE.END);
    await settle();

    expect(store().playerState).toBe(QURAN_PLAYER_STATE.PAUSED);
    expect(store().repeat).toMatchObject({ round: 2, rounds: 3 });
    expect(loads()).toBe(queued);
  });

  it("hold on a seek inside the round", async () => {
    await startRepeat();
    playOn(1, 2);
    await quranAudioPlayer.seekTo(1);

    expect(store().repeat?.round).toBe(1);
    expect(audioEngineFake.commands).toContain("seek:1");
  });

  it("pause at a round's end for a timer that waits for the surah's end", async () => {
    await startRepeat();
    usePlaybackTimerStore.getState().setItemEnd(TIMER_ITEM.SURAH);
    playOn(1, 1);
    reachEnd();
    expect(audioEngineFake.commands).not.toContain("pauseAtEnd:true");
    playOn(2, 2);
    reachEnd();
    await settle();

    expect(audioEngineFake.commands).toContain("pauseAtEnd:true");
  });

  it("are forgotten by a stop", async () => {
    await startRepeat();
    playOn(1, 3);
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

  it("are forgotten by a surah played in Listen", async () => {
    await startRepeat();
    await quranAudioPlayer.playSurah(2);

    expect(store().repeat).toBeNull();
    expect(store().queue?.kind).not.toBe(QURAN_QUEUE_KIND.REPEAT);
  });

  it("ignore the listen mode's repeat while a repeat plays", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.ONCE });
    await quranAudioPlayer.setListenMode(QURAN_LISTEN_MODE.REPEAT_SURAH);

    expect(repeatModes().at(-1)).toBe(`repeat:${AUDIO_REPEAT.OFF}`);
  });
});

describe("a looped repeat's rounds", () => {
  const LONG = { from: { surah: 2, ayah: 1 }, to: { surah: 2, ayah: 34 } };

  it("count on each loop, and the last round turns the loop off", async () => {
    await startRepeat(LONG);
    playOn(1, 33);
    wrap();
    await settle();
    expect(store().repeat?.round).toBe(2);
    expect(repeatModes().at(-1)).toBe(`repeat:${AUDIO_REPEAT.QUEUE}`);

    playOn(1, 33);
    wrap();
    await settle();
    expect(store().repeat?.round).toBe(3);
    expect(repeatModes().at(-1)).toBe(`repeat:${AUDIO_REPEAT.OFF}`);
  });

  it("count a round whose first report never came, and end after the last", async () => {
    await startRepeat({
      to: { surah: 2, ayah: 257 },
      each: REPEAT_EACH.FIVE,
      passage: REPEAT_PASSAGE.TEN,
    });
    expect(files()).toHaveLength(15);
    expect(audioEngineFake.queue()?.repeat).toBe(AUDIO_REPEAT.QUEUE);
    playOn(1, 14);
    for (let round = 2; round <= 10; round++) {
      pass(1);
      audioEngineFake.track(1, AUDIO_CAUSE.END);
      await settle();
      expect(store().repeat?.round).toBe(round);
      // The loop stays on until the last round starts.
      const mode = round < 10 ? AUDIO_REPEAT.QUEUE : AUDIO_REPEAT.OFF;
      expect(repeatModes().at(-1)).toBe(`repeat:${mode}`);
      playOn(2, 14);
    }
    await settle();
    expect(repeatModes().at(-1)).toBe(`repeat:${AUDIO_REPEAT.OFF}`);

    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    await settle();
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
  });

  it("count a doubled report of the first track once", async () => {
    await startRepeat(LONG);
    playOn(1, 33);
    wrap();
    wrap();
    pass(1);
    audioEngineFake.track(0, AUDIO_CAUSE.END);

    expect(store().repeat?.round).toBe(2);
    await settle();
    expect(store().playError).toBeNull();
  });

  it("hold on a move from outside, as a headset's previous", async () => {
    await startRepeat(LONG);
    playOn(1, 33);
    audioEngineFake.track(0, AUDIO_CAUSE.SKIP);

    expect(store().repeat?.round).toBe(1);
  });

  it("go on until stopped, with the loop on and one load", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.UNTIL_STOP });
    const queue = store().queue;
    const queued = loads();
    for (let n = 0; n < 12; n++) {
      playOn(1, 2);
      wrap();
    }
    await settle();

    expect(store().repeat).toMatchObject({ round: 13, rounds: null });
    expect(repeatModes().every((mode) => mode === `repeat:${AUDIO_REPEAT.QUEUE}`)).toBe(true);
    expect(store().queue).toBe(queue);
    expect(loads()).toBe(queued);
  });

  it("count a one-ayah loop only once its ayah reached its end", async () => {
    await startRepeat({ to: { surah: 2, ayah: 255 }, passage: REPEAT_PASSAGE.UNTIL_STOP });
    midTrack();
    wrap();
    expect(store().repeat?.round).toBe(1);

    reachEnd();
    wrap();
    wrap();
    expect(store().repeat?.round).toBe(2);

    reachEnd();
    wrap();
    expect(store().repeat?.round).toBe(3);
  });

  it("stop looping for a timer that waits for the surah's end", async () => {
    await startRepeat({ passage: REPEAT_PASSAGE.UNTIL_STOP });
    usePlaybackTimerStore.getState().setItemEnd(TIMER_ITEM.SURAH);
    await settle();

    expect(repeatModes().at(-1)).toBe(`repeat:${AUDIO_REPEAT.OFF}`);
  });
});

describe("a change of reciter", () => {
  it("carries a repeat over at its round", async () => {
    await startRepeat();
    playOn(1, 4);
    const queued = loads();

    await expect(quranAudioPlayer.continueOnReciter(2, 256)).resolves.toBe(REPEAT_CARRY.KEPT);
    expect(loads()).toBe(queued + 1);
    expect(store().repeat).toMatchObject({ round: 2, rounds: 3 });
    expect(audioEngineFake.commands.at(-2)).toBe("jump:3");
  });

  it("asks once whether the new reciter can repeat", async () => {
    await startRepeat();
    const asks = jest.spyOn(quranAudioPlayer, "canRepeat");

    await quranAudioPlayer.continueOnReciter(2, 256);
    expect(asks).toHaveBeenCalledTimes(1);
    asks.mockRestore();
  });

  it("says a carried-over repeat failed when it cannot start", async () => {
    await startRepeat();
    playOn(1, 4);
    audioEngineFake.fail("load", new Error("no network"));

    await expect(quranAudioPlayer.continueOnReciter(2, 256)).resolves.toBe(REPEAT_CARRY.FAILED);
  });

  it("drops a repeat the new reciter cannot play, and recites on from the ayah", async () => {
    await startRepeat();
    playOn(1, 4);
    await surahReciterOnly();

    const carry = await quranAudioPlayer.continueOnReciter(2, 256);
    expect(carry).toBe(REPEAT_CARRY.DROPPED);
    expect(store().repeat).toBeNull();
    expect(store().queue?.kind).not.toBe(QURAN_QUEUE_KIND.REPEAT);
  });

  it("recites on from the ayah when no repeat plays", async () => {
    await quranAudioPlayer.playAyah(2, 1);
    await expect(quranAudioPlayer.continueOnReciter(2, 1)).resolves.toBe(REPEAT_CARRY.NONE);
    expect(store().repeat).toBeNull();
  });
});

describe("whether Repeat is offered", () => {
  it("is yes with a reciter that has a file per ayah", async () => {
    await expect(quranAudioPlayer.canRepeat()).resolves.toBe(true);
  });

  it("is no when only reciters with a file per surah are left", async () => {
    await surahReciterOnly();

    await expect(quranAudioPlayer.canRepeat()).resolves.toBe(false);
  });
});

describe("audio that never sounds", () => {
  // A play whose audio buffers and never sounds, as with no working output.
  const startUnheard = async (over: Partial<RepeatChoice> = {}) => {
    await expect(quranAudioPlayer.playRepeat(choice(over), ayahsIn)).resolves.toBe(true);
    audioEngineFake.track(0);
    audioEngineFake.state(AUDIO_STATE.BUFFERING);
  };
  const ONE_AYAH_UNTIL_STOP = { to: { surah: 2, ayah: 255 }, passage: REPEAT_PASSAGE.UNTIL_STOP };
  const failedWith = (queue: QuranQueueKind) => {
    expect(store().playError).toEqual({
      surah: 2,
      kind: QURAN_PLAY_ERROR.STREAM,
      queue,
      recitationId: "minshawi-murattal",
    });
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(audioEngineFake.commands.at(-1)).toBe("clear");
  };
  const requests = () => audioEngineFake.commands.filter((c) => c !== "clear").length;

  // A dead play ends at its second unheard track; one alone may be mis-measured.
  const stillOn = () => {
    expect(store().playError).toBeNull();
    expect(store().playerState).not.toBe(QURAN_PLAYER_STATE.IDLE);
  };

  it("ends an endless repeat of one ayah at its second wrap, with nothing more asked", async () => {
    await startUnheard(ONE_AYAH_UNTIL_STOP);
    wrap();
    await settle();
    stillOn();
    wrap();
    await settle();
    failedWith(QURAN_QUEUE_KIND.REPEAT);

    const asked = requests();
    wrap();
    wrap();
    await settle();
    expect(requests()).toBe(asked);
  });

  it("ends a repeat of one ayah at its second wrap after a heard one", async () => {
    await startRepeat(ONE_AYAH_UNTIL_STOP);
    audioEngineFake.progress(3, 3);
    wrap();
    audioEngineFake.state(AUDIO_STATE.BUFFERING);
    await settle();
    expect(store().repeat?.round).toBe(2);
    wrap();
    await settle();
    stillOn();
    wrap();
    await settle();
    failedWith(QURAN_QUEUE_KIND.REPEAT);
  });

  it("ends a listed repeat at its second unheard track, counting no round", async () => {
    await startUnheard({ to: { surah: 2, ayah: 258 } });
    pass(0.4);
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    await settle();
    stillOn();
    pass(0.4);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    await settle();

    failedWith(QURAN_QUEUE_KIND.REPEAT);
    expect(store().repeat).toBeNull();
  });

  it("ends a looped repeat whose tracks move on unheard", async () => {
    await startUnheard({ to: { surah: 2, ayah: 257 }, passage: REPEAT_PASSAGE.UNTIL_STOP });
    playOn(1, 2);
    await settle();

    failedWith(QURAN_QUEUE_KIND.REPEAT);
  });

  it("ends a plain play at its second unheard track and tries again from the first", async () => {
    await expect(quranAudioPlayer.playFromHere(2, 280)).resolves.toBe(true);
    audioEngineFake.track(0);
    audioEngineFake.state(AUDIO_STATE.BUFFERING);
    pass(0.4);
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    await settle();
    stillOn();
    pass(0.4);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    await settle();
    failedWith(QURAN_QUEUE_KIND.FROM_HERE);

    await quranAudioPlayer.retry();
    expect(store().queue).toMatchObject({ kind: QURAN_QUEUE_KIND.FROM_HERE, fromAyah: 280 });
  });

  it("ends at the second wrap once paused", async () => {
    await startUnheard(ONE_AYAH_UNTIL_STOP);
    await quranAudioPlayer.pause();
    wrap();
    wrap();
    await settle();

    failedWith(QURAN_QUEUE_KIND.REPEAT);
  });

  it("ends at once when closed, and a late wrap asks for nothing", async () => {
    await startUnheard(ONE_AYAH_UNTIL_STOP);
    await quranAudioPlayer.stop();
    const asked = requests();
    wrap();
    wrap();
    await settle();

    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(store().playError).toBeNull();
    expect(requests()).toBe(asked);
  });

  it("tries the repeat again from its round", async () => {
    await startUnheard(ONE_AYAH_UNTIL_STOP);
    wrap();
    wrap();
    await settle();
    const before = loads();

    await quranAudioPlayer.retry();
    expect(loads()).toBe(before + 1);
    expect(store().queue?.kind).toBe(QURAN_QUEUE_KIND.REPEAT);
    expect(store().repeat).toMatchObject({ round: 1, rounds: null });
    expect(store().playError).toBeNull();
  });

  it("keeps the failure when the reciter can no longer repeat", async () => {
    await startUnheard(ONE_AYAH_UNTIL_STOP);
    wrap();
    wrap();
    await settle();
    const before = loads();

    await surahReciterOnly();
    await quranAudioPlayer.retry();
    expect(loads()).toBe(before);
    failedWith(QURAN_QUEUE_KIND.REPEAT);
  });

  it("ends a single ayah that played about none", async () => {
    await expect(quranAudioPlayer.playAyah(2, 255)).resolves.toBe(true);
    audioEngineFake.track(0);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    pass(QURAN_HEARD.NONE / 2);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    await settle();

    failedWith(QURAN_QUEUE_KIND.AYAH);
  });

  it("ends at a last track that ends unheard", async () => {
    await expect(quranAudioPlayer.playFromHere(2, 285)).resolves.toBe(true);
    audioEngineFake.track(0);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    pass(3);
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    audioEngineFake.state(AUDIO_STATE.BUFFERING);
    pass(0.3);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    await settle();

    failedWith(QURAN_QUEUE_KIND.FROM_HERE);
  });

  it.each([
    ["a single ayah, before it buffered", () => quranAudioPlayer.playAyah(2, 255), false],
    ["a single ayah, once it buffered", () => quranAudioPlayer.playAyah(2, 255), true],
    ["a queue on its first track", () => quranAudioPlayer.playFromHere(2, 284), true],
  ])("ignores a late end of an older queue in %s", async (_name, play, buffered) => {
    await expect(play()).resolves.toBe(true);
    audioEngineFake.track(0);
    if (buffered) audioEngineFake.state(AUDIO_STATE.BUFFERING);
    pass(0.3);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
    await settle();

    expect(store().playError).toBeNull();
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.LOADING);
  });
});

describe("audio that sounds briefly or late", () => {
  const sounding = async () => {
    await expect(quranAudioPlayer.playFromHere(2, 280)).resolves.toBe(true);
    audioEngineFake.track(0);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    pass(3);
    audioEngineFake.progress(2.5, 3);
  };
  const playingOn = () =>
    store().playError === null && store().playerState !== QURAN_PLAYER_STATE.IDLE;

  it("counts a real 0.28 s first ayah heard whose playing was handled late", async () => {
    await expect(quranAudioPlayer.playFromHere(2, 280)).resolves.toBe(true);
    audioEngineFake.track(0);
    pass(0.1);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    pass(0.18);
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    pass(3);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    await settle();

    expect(playingOn()).toBe(true);
    expect(store().currentAyah).toBe(282);
  });

  it("keeps playing past an ayah that started and ended in one burst", async () => {
    await sounding();
    audioEngineFake.state(AUDIO_STATE.BUFFERING);
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    pass(2);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    pass(3);
    audioEngineFake.track(3, AUDIO_CAUSE.END);
    await settle();

    expect(playingOn()).toBe(true);
    expect(store().currentAyah).toBe(283);
  });

  it("ends at two tracks in a row that played about none, not at one", async () => {
    await sounding();
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    pass(QURAN_HEARD.NONE / 2);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    await settle();
    expect(playingOn()).toBe(true);

    pass(QURAN_HEARD.NONE / 2);
    audioEngineFake.track(3, AUDIO_CAUSE.END);
    await settle();
    expect(store().playError).toMatchObject({ queue: QURAN_QUEUE_KIND.FROM_HERE });
  });

  it("keeps a short ayah heard when the next one buffers before it ends", async () => {
    await sounding();
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    pass(0.4);
    audioEngineFake.state(AUDIO_STATE.BUFFERING);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    await settle();

    expect(playingOn()).toBe(true);
    expect(store().currentAyah).toBe(282);
  });

  it("counts a 2.05 s ayah at 1.5x heard whose clock stayed at its start", async () => {
    useQuranAudioStore.setState({ playbackRate: 1.5 });
    await sounding();
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    audioEngineFake.progress(0, 2.05);
    pass(2.05 / 1.5);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    pass(3);
    audioEngineFake.track(3, AUDIO_CAUSE.END);
    await settle();

    expect(playingOn()).toBe(true);
  });

  it("counts an ayah heard that sounded only after a slow start", async () => {
    await sounding();
    audioEngineFake.state(AUDIO_STATE.BUFFERING);
    audioEngineFake.track(1, AUDIO_CAUSE.END);
    pass(20);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    pass(1);
    audioEngineFake.track(2, AUDIO_CAUSE.END);
    await settle();

    expect(playingOn()).toBe(true);
    expect(store().currentAyah).toBe(282);
  });
});
