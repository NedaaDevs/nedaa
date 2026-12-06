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
// Saved surahs, as "<recitation id>/<surah>".
const mockSaved = new Set<string>();
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: {
    getSurahFilePath: (id: string, surah: number) =>
      mockSaved.has(`${id}/${surah}`) ? `file:///quran/${id}/${surah}.mp3` : null,
    getLocalPath: async () => null,
  },
}));
jest.mock("@/stores/quranDownload", () => ({
  useQuranDownloadStore: { getState: () => ({ revision: 0 }) },
}));
jest.mock("@/stores/quran", () => ({ useQuranStore: { getState: () => ({}) } }));
jest.mock("@/services/quran-content-db", () => ({ QuranContentDB: {} }));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: async () => ({ baseUrl: "https://cdn.test" }) },
}));
jest.mock("@/utils/network", () => ({ readOffline: jest.fn(async () => true) }));
jest.mock("@/services/quran-audio/playStats", () => ({ trackPlay: jest.fn() }));
jest.mock("@/utils/nowPlayingArtwork", () => ({ resolveNowPlayingArtwork: jest.fn() }));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => {
  const listen = {
    id: "zahrani-murattal",
    granularity: "surah",
    style: jest.requireActual("@/constants/QuranListen").MURATTAL_STYLE,
    basePath: "zahrani",
    fileFormat: "mp3",
  };
  const reader = { ...listen, id: "minshawi-murattal", granularity: "ayah" };
  return {
    quranReciterRegistry: {
      resolveListenRecitation: jest.fn(async () => listen),
      getRecitationById: async () => reader,
      readerRecitations: async () => [reader],
      reciterOf: jest.fn(async () => null),
      localizedName: jest.fn(() => ""),
    },
  };
});

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { AUDIO_CAUSE, AUDIO_COMMAND, AUDIO_OWNER, AUDIO_STATE } from "@/constants/AudioEngine";
import { audioEngine } from "@/services/audio/audioEngine";
import { audioEngineFake } from "@/test-helpers/audioEngineFake";
import { trackPlay } from "@/services/quran-audio/playStats";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { LISTEN_PLACE, MURATTAL_STYLE, QURAN_PLAY_ERROR } from "@/constants/QuranListen";
import {
  QURAN_GRANULARITY,
  QURAN_LISTEN_MODE,
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
  type QuranReciter,
  type QuranRecitation,
} from "@/types/quran-audio";
import { localizedSurahName } from "@/utils/surahName";
import { readOffline } from "@/utils/network";
import { styleLabel } from "@/utils/quranListen";
import i18n from "@/localization/i18n";
/* eslint-enable import/first */

const KAHF = 18;
const ZAHRANI = "zahrani-murattal";
/** A surah voice: one gapless file per surah. */
const voice = (id: string): QuranRecitation => ({
  id,
  style: "Murattal",
  riwayah: "hafs",
  granularity: QURAN_GRANULARITY.SURAH,
  basePath: id,
  fileFormat: "mp3",
  ayahCount: 6236,
  bytesApprox: 0,
  published: true,
});
const ZAHRANI_VOICE = voice(ZAHRANI);
/** A reciter the registry names. */
const ALI_JABER: QuranReciter = {
  id: "ali-jaber",
  nameArabic: "علي جابر",
  nameEnglish: "Ali Jaber",
  recitations: [ZAHRANI_VOICE],
};
/** Another voice, chosen after a play. */
const HUSARY = voice("husary-murattal");
/** Saves a surah of a voice on the phone. */
const save = (surah: number, recitationId = ZAHRANI) => mockSaved.add(`${recitationId}/${surah}`);
const store = () => useQuranAudioStore.getState();
const athkar = audioEngine.channel(AUDIO_OWNER.ATHKAR, {});
const owner = () => audioEngine.current();

/** Lets every pending promise settle. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/** Plays a surah whose stream fails before any sound. */
const failToPlay = async (surah: number) => {
  await quranAudioPlayer.playSurah(surah);
  audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
  await settle();
};

beforeEach(async () => {
  jest.clearAllMocks();
  audioEngineFake.reset();
  mockSaved.clear();
  await quranAudioPlayer.stop();
  useQuranAudioStore.setState({
    playError: null,
    fromDevice: false,
    listenMode: QURAN_LISTEN_MODE.STOP,
    playbackRate: 1,
  });
});

describe("a surah that fails to play", () => {
  it("is kept after the player is let go, until a stop clears it", async () => {
    await failToPlay(KAHF);

    expect(store().playError).toEqual({ surah: KAHF, kind: QURAN_PLAY_ERROR.STREAM });
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(owner()).not.toBe(AUDIO_OWNER.QURAN);

    await quranAudioPlayer.stop();
    expect(store().playError).toBeNull();
  });

  it("is cleared by a stop even when the player fails to pause", async () => {
    await failToPlay(KAHF);
    audioEngineFake.fail("pause", new Error("no player"));
    await quranAudioPlayer.stop();

    expect(store().playError).toBeNull();
  });

  it("stays cleared by a stop that comes while it is let go", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    const releaseClear = audioEngineFake.hold("clear");
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();

    await quranAudioPlayer.stop();
    releaseClear();
    await settle();

    expect(store().playError).toBeNull();
  });

  it("stays cleared when Athkar takes the player while it is let go", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    const releaseClear = audioEngineFake.hold("clear");
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();

    await athkar.acquire();
    releaseClear();
    await settle();

    expect(store().playError).toBeNull();
    expect(owner()).toBe(AUDIO_OWNER.ATHKAR);
    athkar.release();
  });

  it("is cleared by a surah that plays", async () => {
    await failToPlay(KAHF);
    await quranAudioPlayer.playSurah(19);
    audioEngineFake.state(AUDIO_STATE.PLAYING);

    expect(store().playError).toBeNull();
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.PLAYING);
  });

  it("blames the download for a saved file, and the connection for a stream", async () => {
    save(KAHF);
    await failToPlay(KAHF);
    expect(store().playError?.kind).toBe(QURAN_PLAY_ERROR.DOWNLOAD);

    await failToPlay(19);
    expect(store().playError?.kind).toBe(QURAN_PLAY_ERROR.STREAM);
  });

  it("says a saved surah plays from the phone", async () => {
    save(KAHF);
    await quranAudioPlayer.playSurah(KAHF);
    expect(store().fromDevice).toBe(true);

    await quranAudioPlayer.playSurah(19);
    expect(store().fromDevice).toBe(false);
  });

  it("is cleared when Athkar takes the player", async () => {
    await failToPlay(KAHF);
    await athkar.acquire();

    expect(store().playError).toBeNull();
    athkar.release();
  });

  it("is cleared, with the phone note, when the reader plays", async () => {
    save(KAHF);
    await failToPlay(KAHF);
    await quranAudioPlayer.playAyah(2, 255);

    expect(store().playError).toBeNull();
    expect(store().fromDevice).toBe(false);
  });
});

describe("a stop that comes with an error", () => {
  it("pauses a surah that was already playing, as any other stop", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();

    expect(store().playError).toBeNull();
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.PAUSED);
    expect(store().queue?.kind).toBe(QURAN_QUEUE_KIND.SURAH);
  });

  it("is dropped when it belongs to a surah a newer play replaced", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    const releaseJump = audioEngineFake.hold("jump");
    const next = quranAudioPlayer.playSurah(19);
    await settle();

    // Surah 18's late error, while 19 still loads.
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();
    releaseJump();
    await next;

    expect(store().playError).toBeNull();
    expect(store().currentSurah).toBe(19);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.LOADING);
  });

  it("does not undo a play that starts while the failed one is let go", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    const releaseClear = audioEngineFake.hold("clear");
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();

    const next = quranAudioPlayer.playSurah(19);
    await settle();
    releaseClear();
    await next;
    await settle();

    expect(store().playError).toBeNull();
    expect(store().currentSurah).toBe(19);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.LOADING);
    expect(owner()).toBe(AUDIO_OWNER.QURAN);
  });
});

describe("a resume after a pause", () => {
  it("counts the time played from the resume, not from before the pause", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    useQuranAudioStore.getState().setProgress(30, 600, 1_000, 1);
    audioEngineFake.state(AUDIO_STATE.PAUSED);

    jest.spyOn(Date, "now").mockReturnValue(61_000);
    audioEngineFake.state(AUDIO_STATE.PLAYING);

    expect(store().position).toBe(30);
    expect(store().positionUpdatedAt).toBe(61_000);
    jest.mocked(Date.now).mockRestore();
  });

  it("keeps the last sample while playing goes on", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    useQuranAudioStore.getState().setProgress(30, 600, 1_000, 1);
    audioEngineFake.state(AUDIO_STATE.PLAYING);

    expect(store().positionUpdatedAt).toBe(1_000);
  });
});

describe("a surah that starts part-way", () => {
  it("is moved to its place before it sounds", async () => {
    await quranAudioPlayer.playSurah(KAHF, ZAHRANI_VOICE, 760);

    const { commands } = audioEngineFake;
    expect(commands).toContain("seek:760");
    expect(commands.indexOf("seek:760")).toBeLessThan(commands.lastIndexOf("play"));
    expect(store().position).toBe(760);
  });

  it("is moved again when the player started it from the beginning", async () => {
    await quranAudioPlayer.playSurah(KAHF, ZAHRANI_VOICE, 760);
    audioEngineFake.commands.length = 0;
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.progress(0.4, 1000);
    await settle();

    expect(audioEngineFake.commands).toContain("seek:760");
  });

  it("is left alone once it sounds at its place", async () => {
    await quranAudioPlayer.playSurah(KAHF, ZAHRANI_VOICE, 760);
    audioEngineFake.commands.length = 0;
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.progress(760.5, 1000);
    audioEngineFake.progress(2, 1000, true);
    await settle();

    expect(audioEngineFake.commands).not.toContain("seek:760");
  });

  it("shows no position short of its place while the seek lands", async () => {
    await quranAudioPlayer.playSurah(KAHF, ZAHRANI_VOICE, 760);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.progress(0.4, 1000);
    audioEngineFake.progress(1.4, 1000);
    await settle();
    expect(store().position).toBe(760);

    audioEngineFake.progress(760.2, 1000);
    await settle();
    expect(store().position).toBe(760.2);
  });

  it("is given up when the lock screen moves to another surah first", async () => {
    await quranAudioPlayer.playSurah(KAHF, ZAHRANI_VOICE, 760);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.commands.length = 0;
    audioEngineFake.track(KAHF, AUDIO_CAUSE.SKIP);
    audioEngineFake.progress(0.4, 1000);
    await settle();

    expect(store().currentSurah).toBe(KAHF + 1);
    expect(audioEngineFake.commands).not.toContain("seek:760");
    expect(store().position).toBe(0.4);
  });

  it("takes the player's position once the seek never lands", async () => {
    await quranAudioPlayer.playSurah(KAHF, ZAHRANI_VOICE, 760);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    for (let i = 0; i <= LISTEN_PLACE.SEEK_SAMPLES; i++) audioEngineFake.progress(i + 0.4, 1000);
    await settle();

    expect(store().position).toBe(LISTEN_PLACE.SEEK_SAMPLES + 0.4);
  });
});

describe("the next and previous surah", () => {
  it("has none before the first surah or after the last", async () => {
    await quranAudioPlayer.playSurah(1);
    expect(quranAudioPlayer.stepTarget(1, -1, false, ZAHRANI_VOICE)).toBeNull();
    expect(quranAudioPlayer.stepTarget(1, 1, false, ZAHRANI_VOICE)).toBe(2);
    expect(quranAudioPlayer.stepTarget(114, 1, false, ZAHRANI_VOICE)).toBeNull();
    expect(quranAudioPlayer.stepTarget(114, -1, false, ZAHRANI_VOICE)).toBe(113);
  });

  it("offline, skips to the nearest saved surah, or has none", async () => {
    save(2);
    save(36);
    await quranAudioPlayer.playSurah(KAHF);

    expect(quranAudioPlayer.stepTarget(KAHF, 1, true, ZAHRANI_VOICE)).toBe(36);
    expect(quranAudioPlayer.stepTarget(KAHF, -1, true, ZAHRANI_VOICE)).toBe(2);
    mockSaved.delete(`${ZAHRANI}/36`);
    expect(quranAudioPlayer.stepTarget(KAHF, 1, true, ZAHRANI_VOICE)).toBeNull();
  });

  it("offline, steps by the saved surahs of the voice it then plays", async () => {
    save(36);
    save(20, HUSARY.id);
    await failToPlay(KAHF);

    // The listener chose another voice after the failure.
    await quranAudioPlayer.playAdjacent(1, true, HUSARY);

    expect(store().currentSurah).toBe(20);
    expect(store().queue?.recitationId).toBe(HUSARY.id);
    expect(quranReciterRegistry.resolveListenRecitation).toHaveBeenCalledTimes(1);
  });

  it("resolves the chosen voice once for a step that is not given one", async () => {
    save(36);
    save(20, HUSARY.id);
    await failToPlay(KAHF);
    jest.mocked(quranReciterRegistry.resolveListenRecitation).mockClear();
    jest.mocked(quranReciterRegistry.resolveListenRecitation).mockResolvedValueOnce(HUSARY);

    await quranAudioPlayer.playAdjacent(1, true);

    expect(store().currentSurah).toBe(20);
    expect(store().queue?.recitationId).toBe(HUSARY.id);
    expect(quranReciterRegistry.resolveListenRecitation).toHaveBeenCalledTimes(1);
  });

  it("reads a step's target from the voice it is given", () => {
    save(36);
    save(20, HUSARY.id);

    expect(quranAudioPlayer.stepTarget(KAHF, 1, true, HUSARY)).toBe(20);
    expect(quranAudioPlayer.stepTarget(KAHF, 1, true, null)).toBeNull();
  });

  it("steps from a failed surah", async () => {
    await failToPlay(KAHF);
    await quranAudioPlayer.playAdjacent(1, false);

    expect(store().currentSurah).toBe(19);
  });

  it("takes one step for two quick presses", async () => {
    await failToPlay(KAHF);
    jest.mocked(trackPlay).mockClear();
    await Promise.all([
      quranAudioPlayer.playAdjacent(1, false),
      quranAudioPlayer.playAdjacent(1, false),
    ]);

    expect(store().currentSurah).toBe(19);
    // One play counted, not two.
    expect(trackPlay).toHaveBeenCalledTimes(1);
  });

  it("is listening from the moment a surah is chosen", async () => {
    const releaseLoad = audioEngineFake.hold("load");
    const play = quranAudioPlayer.playSurah(KAHF);
    await settle();

    expect(store().queue?.kind).toBe(QURAN_QUEUE_KIND.SURAH);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.LOADING);
    releaseLoad();
    await play;
  });
});

describe("the speed", () => {
  it("plays a surah at the person's speed", async () => {
    useQuranAudioStore.setState({ playbackRate: 1.25 });

    await quranAudioPlayer.playSurah(KAHF);

    const { commands } = audioEngineFake;
    expect(commands.slice(commands.lastIndexOf("load"))).toContain("rate:1.25");
  });

  it("keeps a new speed and plays at it at once", async () => {
    await quranAudioPlayer.playSurah(KAHF);

    await quranAudioPlayer.setPlaybackRate(1.5);

    expect(store().playbackRate).toBe(1.5);
    expect(audioEngineFake.commands.at(-1)).toBe("rate:1.5");
  });

  it.each([0.75, 1.5])("stamps each position with the speed it moves at: %s", async (rate) => {
    await quranAudioPlayer.setPlaybackRate(rate);
    await quranAudioPlayer.playSurah(KAHF);
    audioEngineFake.state(AUDIO_STATE.PLAYING);

    audioEngineFake.progress(20, 600);

    expect(store()).toMatchObject({ position: 20, positionRate: rate });
  });
});

describe("a surah reached from outside the app", () => {
  /** Plays `from`, then the lock screen moves to `to`, whose stream fails. */
  const moveFromOutside = async (from: number, to: number) => {
    await quranAudioPlayer.playSurah(from);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.track(to - 1, AUDIO_CAUSE.SKIP);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();
  };

  it("offline, steps on to the nearest saved surah", async () => {
    save(5);
    await moveFromOutside(1, 2);

    expect(store().currentSurah).toBe(5);
    expect(audioEngineFake.commands).toContain("jump:4");
    expect(audioEngineFake.commands.at(-1)).toBe("play");
  });

  it("offline, steps back the same way it was moved", async () => {
    save(3);
    save(12);
    await moveFromOutside(10, 9);

    expect(store().currentSurah).toBe(3);
  });

  it("offline, steps on past a Next that wrapped to the first surah", async () => {
    save(3);
    save(100);
    await moveFromOutside(114, 1);

    expect(store().currentSurah).toBe(3);
  });

  it("offline, steps back past a Previous that wrapped to the last surah", async () => {
    save(3);
    save(100);
    await moveFromOutside(1, 114);

    expect(store().currentSurah).toBe(100);
  });

  it("online, fails with the error shown", async () => {
    jest.mocked(readOffline).mockResolvedValueOnce(false);
    save(5);
    await moveFromOutside(1, 2);

    expect(store().playError).toEqual({ surah: 2, kind: QURAN_PLAY_ERROR.STREAM });
    expect(audioEngineFake.commands).not.toContain("jump:4");
  });

  it("fails with the error shown when no saved surah lies that way", async () => {
    save(1);
    await moveFromOutside(1, 2);

    expect(store().playError).toEqual({ surah: 2, kind: QURAN_PLAY_ERROR.STREAM });
  });

  it("is not stepped past when it is saved", async () => {
    save(2);
    save(5);
    await moveFromOutside(1, 2);

    expect(store().playError).toEqual({ surah: 2, kind: QURAN_PLAY_ERROR.DOWNLOAD });
  });

  it("is left alone once it plays", async () => {
    save(5);
    await quranAudioPlayer.playSurah(1);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.track(1, AUDIO_CAUSE.SKIP);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();

    expect(store().currentSurah).toBe(2);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.PAUSED);
  });

  it("is left alone once it reports progress", async () => {
    save(5);
    await quranAudioPlayer.playSurah(1);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    audioEngineFake.track(1, AUDIO_CAUSE.SKIP);
    audioEngineFake.progress(4, 300);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();

    expect(store().currentSurah).toBe(2);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.PAUSED);
    expect(store().playError).toBeNull();
    expect(jest.mocked(readOffline)).not.toHaveBeenCalled();
  });

  it("is not a surah the app chose itself", async () => {
    save(5);
    await quranAudioPlayer.playSurah(1);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    await quranAudioPlayer.playSurah(2);
    audioEngineFake.track(1, AUDIO_CAUSE.SKIP);
    audioEngineFake.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();

    expect(store().playError).toEqual({ surah: 2, kind: QURAN_PLAY_ERROR.STREAM });
    expect(jest.mocked(readOffline)).not.toHaveBeenCalled();
  });
});

describe("the system's media card", () => {
  it("stops through the app's own Stop", async () => {
    const stop = jest.spyOn(quranAudioPlayer, "stop");
    await quranAudioPlayer.playSurah(KAHF);

    audioEngineFake.press(AUDIO_COMMAND.STOP);
    await settle();

    expect(stop).toHaveBeenCalledTimes(1);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(owner()).not.toBe(AUDIO_OWNER.QURAN);
    stop.mockRestore();
  });

  it("names the surah, then the reciter and style", async () => {
    jest.mocked(quranReciterRegistry.reciterOf).mockResolvedValueOnce(ALI_JABER);
    jest.mocked(quranReciterRegistry.localizedName).mockReturnValueOnce("Ali Jaber");
    await quranAudioPlayer.playSurah(KAHF);

    const track = audioEngineFake.queue()?.tracks[KAHF - 1];
    expect(track?.title).toBe(localizedSurahName(KAHF));
    expect(track?.artist).toBe(`Ali Jaber · ${styleLabel(i18n.t.bind(i18n), MURATTAL_STYLE)}`);
  });

  it("shows the style alone while the reciter is unknown", async () => {
    await quranAudioPlayer.playSurah(KAHF);

    expect(audioEngineFake.queue()?.tracks[0].artist).toBe(
      styleLabel(i18n.t.bind(i18n), MURATTAL_STYLE)
    );
  });

  it("names the reader's surah in the app's language", async () => {
    await quranAudioPlayer.playAyah(KAHF, 1);

    expect(audioEngineFake.queue()?.tracks[0].title).toBe(localizedSurahName(KAHF));
  });
});
