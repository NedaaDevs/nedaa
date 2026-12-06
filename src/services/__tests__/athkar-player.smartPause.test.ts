jest.mock("react-native-nitro-player", () => ({
  TrackPlayer: {
    pause: jest.fn(async () => {}),
    play: jest.fn(async () => {}),
    playSong: jest.fn(async () => {}),
    setRepeatMode: jest.fn(async () => {}),
    setPlaybackSpeed: jest.fn(async () => {}),
  },
  PlayerQueue: {
    createPlaylist: jest.fn(async () => "playlist"),
    addTracksToPlaylist: jest.fn(async () => {}),
    loadPlaylist: jest.fn(async () => {}),
    deletePlaylist: jest.fn(async () => {}),
  },
}));
type Handlers = {
  onProgress: (position: number, duration: number, seeked: boolean) => void;
  onPlaybackStateChange: (state: string) => void;
};
const mockNitro: { handlers?: Handlers } = {};
jest.mock("@/services/audio/nitroSession", () => ({
  nitroSession: {
    register: jest.fn((_owner: string, handlers: Handlers) => {
      mockNitro.handlers = handlers;
    }),
    ensureStarted: jest.fn(async () => {}),
    acquire: jest.fn(async () => {}),
    release: jest.fn(),
  },
}));
jest.mock("@/services/athkar-audio-download", () => ({
  audioDownloadManager: { getLocalPath: jest.fn(async () => null) },
}));
jest.mock("@/services/athkar-reciter-registry", () => ({
  reciterRegistry: {
    fetchManifest: jest.fn(async () => ({ files: {} })),
    getCachedCatalog: jest.fn(() => null),
  },
  getLocalizedName: jest.fn(),
}));
jest.mock("@/stores/athkar-audio", () => ({
  useAthkarAudioStore: {
    getState: () => ({
      selectedReciterId: "reciter",
      setPosition: jest.fn(),
      setDuration: jest.fn(),
    }),
  },
}));
jest.mock("@/utils/nowPlayingArtwork", () => ({ resolveNowPlayingArtwork: jest.fn() }));
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
jest.mock("@/services/athkar-db", () => ({ AthkarDB: {} }));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: { getState: () => ({ locationDetails: { timezone: "Asia/Riyadh" } }) },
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

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { TrackPlayer } from "react-native-nitro-player";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import { SMART_PAUSE } from "@/constants/AthkarAudio";
import { athkarPlayer } from "@/services/athkar-player";
import { reciterRegistry } from "@/services/athkar-reciter-registry";
import { useAthkarStore } from "@/stores/athkar";
import { later } from "@/test-helpers/promises";
import { PLAYER_STATE } from "@/types/athkar-audio";
/* eslint-enable import/first */

const FIRST = "1";
const SECOND = "2";
/** Seconds of a short dhikr, which earns the longest silence after it. */
const SHORT = SMART_PAUSE.SHORT_THRESHOLD - 2;
/** Orders no audio map holds, so each file is keyed by its dhikr's id. */
const dhikr = (id: string, order: number) => ({
  id,
  title: "",
  text: "",
  count: 1,
  type: ATHKAR_TYPE.MORNING,
  order,
});
const state = () => useAthkarStore.getState();
/** The player's step after each recitation, watched from outside. */
const advancing = () => athkarPlayer as unknown as { onRepeatComplete: () => Promise<void> };

/** Plays the first of two short athkar to its end, into the silence after it. */
const intoTheSilence = async () => {
  await athkarPlayer.startAndJumpTo(FIRST);
  mockNitro.handlers!.onPlaybackStateChange("playing");
  mockNitro.handlers!.onProgress(SHORT - 1, SHORT, false);
  // The file loops back to its start: its one recitation is done.
  mockNitro.handlers!.onProgress(0.1, SHORT, false);
  await jest.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  jest.useFakeTimers();
  useAthkarStore.setState({
    currentType: ATHKAR_TYPE.MORNING,
    morningAthkarList: [dhikr(FIRST, 9998), dhikr(SECOND, 9999)],
    currentProgress: [],
    playerState: PLAYER_STATE.IDLE,
    loadingAthkarId: null,
  });
  jest.mocked(reciterRegistry.fetchManifest).mockResolvedValue({
    id: "reciter",
    version: 1,
    type: "clips",
    files: {
      [FIRST]: { url: "a", duration: SHORT, size: 1 },
      [SECOND]: { url: "b", duration: SHORT, size: 1 },
    },
  });
});
afterEach(async () => {
  await athkarPlayer.stop();
  jest.useRealTimers();
  jest.clearAllMocks();
});

describe("the silence between athkar", () => {
  test("is marked from when it starts until the next dhikr plays", async () => {
    await intoTheSilence();
    expect(state().smartPausing).toBe(true);
    expect(state().playerState).toBe(PLAYER_STATE.LOADING);

    await jest.advanceTimersByTimeAsync(SMART_PAUSE.SHORT_PAUSE);
    expect(state().smartPausing).toBe(false);
    expect(state().currentAthkarId).toBe(SECOND);
  });

  test("is unmarked by a stop", async () => {
    await intoTheSilence();
    await athkarPlayer.stop();

    expect(state().smartPausing).toBe(false);
  });

  test.each([
    ["next", () => athkarPlayer.next()],
    ["previous", () => athkarPlayer.previous()],
    ["a jump", () => athkarPlayer.jumpTo(SECOND)],
  ])("is unmarked by %s, and the dhikr it reaches shows as playing", async (_, step) => {
    await intoTheSilence();
    await step();
    mockNitro.handlers!.onPlaybackStateChange("playing");

    expect(state().smartPausing).toBe(false);
    expect(state().playerState).toBe(PLAYER_STATE.PLAYING);
  });

  test("is unmarked when the player fails to pause into it", async () => {
    await athkarPlayer.startAndJumpTo(FIRST);
    mockNitro.handlers!.onPlaybackStateChange("playing");
    jest.mocked(TrackPlayer.pause).mockRejectedValueOnce(new Error("no player"));
    const advance = jest.spyOn(advancing(), "onRepeatComplete");
    mockNitro.handlers!.onProgress(SHORT - 1, SHORT, false);
    mockNitro.handlers!.onProgress(0.1, SHORT, false);

    await expect(advance.mock.results[0].value).rejects.toThrow("no player");
    expect(state().smartPausing).toBe(false);
  });

  test("cut short, ends its wait without a step of its own", async () => {
    const advance = jest.spyOn(advancing(), "onRepeatComplete");
    await intoTheSilence();
    let ended = false;
    void advance.mock.results[0].value.then(() => (ended = true));
    jest.mocked(TrackPlayer.playSong).mockClear();

    await athkarPlayer.next();
    await jest.advanceTimersByTimeAsync(SMART_PAUSE.SHORT_PAUSE);

    expect(ended).toBe(true);
    // The step is the one next took; the silence adds none.
    expect(TrackPlayer.playSong).toHaveBeenCalledTimes(1);
  });

  test("is not marked for a dhikr that loads", async () => {
    const song = later();
    jest.mocked(TrackPlayer.playSong).mockReturnValueOnce(song.promise);
    const start = athkarPlayer.startAndJumpTo(FIRST);
    await jest.advanceTimersByTimeAsync(0);

    expect(state().playerState).toBe(PLAYER_STATE.LOADING);
    expect(state().smartPausing).toBe(false);
    song.release();
    await start;
  });
});
