type Listener = (...args: unknown[]) => void;
const mockNitro: { state?: Listener; track?: Listener } = {};

jest.mock("react-native-nitro-player", () => ({
  TrackPlayer: {
    configure: jest.fn(async () => {}),
    onChangeTrack: jest.fn(),
    onPlaybackStateChange: jest.fn((fn: Listener) => {
      mockNitro.state = fn;
    }),
    onPlaybackProgressChange: jest.fn(),
    pause: jest.fn(async () => {}),
    play: jest.fn(async () => {}),
    playSong: jest.fn(async () => {}),
    seek: jest.fn(async () => {}),
    skipToIndex: jest.fn(async () => {}),
    setRepeatMode: jest.fn(async () => {}),
  },
  PlayerQueue: {
    createPlaylist: jest.fn(async () => "playlist"),
    addTracksToPlaylist: jest.fn(async () => {}),
    loadPlaylist: jest.fn(async () => {}),
    deletePlaylist: jest.fn(async () => {}),
  },
}));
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
jest.mock("@/services/quran-audio/playStats", () => ({ trackPlay: jest.fn() }));
jest.mock("@/utils/nowPlayingArtwork", () => ({ resolveNowPlayingArtwork: jest.fn() }));
jest.mock("@/services/quran-audio/quranReciterRegistry", () => {
  const listen = {
    id: "zahrani-murattal",
    granularity: "surah",
    basePath: "zahrani",
    fileFormat: "mp3",
  };
  const reader = { ...listen, id: "minshawi-murattal", granularity: "ayah" };
  return {
    quranReciterRegistry: {
      resolveListenRecitation: jest.fn(async () => listen),
      getRecitationById: async () => reader,
      readerRecitations: async () => [reader],
      reciterOf: async () => null,
      localizedName: () => "",
    },
  };
});

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { PlayerQueue, TrackPlayer } from "react-native-nitro-player";

import { nitroSession } from "@/services/audio/nitroSession";
import { trackPlay } from "@/services/quran-audio/playStats";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAY_ERROR } from "@/constants/QuranListen";
import {
  QURAN_GRANULARITY,
  QURAN_LISTEN_MODE,
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
  type QuranRecitation,
} from "@/types/quran-audio";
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
/** Another voice, chosen after a play. */
const HUSARY = voice("husary-murattal");
/** Saves a surah of a voice on the phone. */
const save = (surah: number, recitationId = ZAHRANI) => mockSaved.add(`${recitationId}/${surah}`);
const store = () => useQuranAudioStore.getState();
const nitroSays = (state: string, reason?: string) => mockNitro.state?.(state, reason);

/** Lets every pending promise settle. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/** A promise this test resolves by hand. */
const held = () => {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
};

/** Plays a surah whose stream fails before any sound. */
const failToPlay = async (surah: number) => {
  await quranAudioPlayer.playSurah(surah);
  nitroSays("stopped", "error");
  await settle();
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockSaved.clear();
  await quranAudioPlayer.stop();
  useQuranAudioStore.setState({
    playError: null,
    fromDevice: false,
    listenMode: QURAN_LISTEN_MODE.STOP,
  });
});

describe("a surah that fails to play", () => {
  it("is kept after the player is let go, until a stop clears it", async () => {
    await failToPlay(KAHF);

    expect(store().playError).toEqual({ surah: KAHF, kind: QURAN_PLAY_ERROR.STREAM });
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.IDLE);
    expect(nitroSession.owns("quran")).toBe(false);

    await quranAudioPlayer.stop();
    expect(store().playError).toBeNull();
  });

  it("is cleared by a stop even when the player fails to pause", async () => {
    await failToPlay(KAHF);
    jest.mocked(TrackPlayer.pause).mockRejectedValueOnce(new Error("no player"));
    await quranAudioPlayer.stop();

    expect(store().playError).toBeNull();
  });

  it("stays cleared by a stop that comes while it is let go", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    const deleting = held();
    jest.mocked(PlayerQueue.deletePlaylist).mockReturnValueOnce(deleting.promise);
    nitroSays("stopped", "error");
    await settle();

    await quranAudioPlayer.stop();
    deleting.release();
    await settle();

    expect(store().playError).toBeNull();
  });

  it("stays cleared when Athkar takes the player while it is let go", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    const deleting = held();
    jest.mocked(PlayerQueue.deletePlaylist).mockReturnValueOnce(deleting.promise);
    nitroSays("stopped", "error");
    await settle();

    await nitroSession.acquire("athkar");
    deleting.release();
    await settle();

    expect(store().playError).toBeNull();
    expect(nitroSession.owns("athkar")).toBe(true);
    nitroSession.release("athkar");
  });

  it("is cleared by a surah that plays", async () => {
    await failToPlay(KAHF);
    await quranAudioPlayer.playSurah(19);
    nitroSays("playing");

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
    await nitroSession.acquire("athkar");

    expect(store().playError).toBeNull();
    nitroSession.release("athkar");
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
    nitroSays("playing");
    nitroSays("stopped", "error");
    await settle();

    expect(store().playError).toBeNull();
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.PAUSED);
    expect(store().queue?.kind).toBe(QURAN_QUEUE_KIND.SURAH);
  });

  it("is dropped when it belongs to a surah a newer play replaced", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    const load = held();
    jest.mocked(TrackPlayer.skipToIndex).mockReturnValueOnce(load.promise.then(() => true));
    const next = quranAudioPlayer.playSurah(19);
    await settle();

    // Surah 18's late error, while 19 still loads.
    nitroSays("stopped", "error");
    await settle();
    load.release();
    await next;

    expect(store().playError).toBeNull();
    expect(store().currentSurah).toBe(19);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.LOADING);
  });

  it("does not undo a play that starts while the failed one is let go", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    const deleting = held();
    jest.mocked(PlayerQueue.deletePlaylist).mockReturnValueOnce(deleting.promise);
    nitroSays("stopped", "error");
    await settle();

    const next = quranAudioPlayer.playSurah(19);
    await settle();
    deleting.release();
    await next;
    await settle();

    expect(store().playError).toBeNull();
    expect(store().currentSurah).toBe(19);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.LOADING);
    expect(nitroSession.owns("quran")).toBe(true);
  });
});

describe("a resume after a pause", () => {
  it("counts the time played from the resume, not from before the pause", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    nitroSays("playing");
    useQuranAudioStore.getState().setProgress(30, 600, 1_000);
    nitroSays("paused");

    jest.spyOn(Date, "now").mockReturnValue(61_000);
    nitroSays("playing");

    expect(store().position).toBe(30);
    expect(store().positionUpdatedAt).toBe(61_000);
    jest.mocked(Date.now).mockRestore();
  });

  it("keeps the last sample while playing goes on", async () => {
    await quranAudioPlayer.playSurah(KAHF);
    nitroSays("playing");
    useQuranAudioStore.getState().setProgress(30, 600, 1_000);
    nitroSays("playing");

    expect(store().positionUpdatedAt).toBe(1_000);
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
    const load = held();
    jest.mocked(PlayerQueue.loadPlaylist).mockReturnValueOnce(load.promise);
    const play = quranAudioPlayer.playSurah(KAHF);
    await settle();

    expect(store().queue?.kind).toBe(QURAN_QUEUE_KIND.SURAH);
    expect(store().playerState).toBe(QURAN_PLAYER_STATE.LOADING);
    load.release();
    await play;
  });
});
