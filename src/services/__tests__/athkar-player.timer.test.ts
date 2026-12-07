jest.mock("@/services/audio/audioEngine", () =>
  jest.requireActual("@/test-helpers/audioEngineFake")
);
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
      repeatLimit: "all",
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
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { AUDIO_CAUSE, AUDIO_STATE } from "@/constants/AudioEngine";
import { TIMER_FADE, TIMER_ITEM } from "@/constants/AudioPlayer";
import { athkarPlayer } from "@/services/athkar-player";
import { reciterRegistry } from "@/services/athkar-reciter-registry";
import { useAthkarStore } from "@/stores/athkar";
import { usePlaybackTimerStore } from "@/stores/playbackTimer";
import { audioEngineFake } from "@/test-helpers/audioEngineFake";
import { PLAYER_STATE } from "@/types/athkar-audio";
/* eslint-enable import/first */

const FIRST = "1";
const LAST = "2";
const SECONDS = 30;
const dhikr = (id: string, order: number) => ({
  id,
  title: "",
  text: "",
  count: 1,
  type: ATHKAR_TYPE.MORNING,
  order,
});
const timers = () => usePlaybackTimerStore.getState();

/** The last dhikr of the session sounds. */
const lastPlaying = async () => {
  await athkarPlayer.startAndJumpTo(LAST);
  audioEngineFake.state(AUDIO_STATE.PLAYING);
};

beforeEach(() => {
  jest.useFakeTimers();
  audioEngineFake.reset();
  usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
  useAthkarStore.setState({
    currentType: ATHKAR_TYPE.MORNING,
    morningAthkarList: [dhikr(FIRST, 9998), dhikr(LAST, 9999)],
    currentProgress: [],
    playerState: PLAYER_STATE.IDLE,
    loadingAthkarId: null,
  });
  jest.mocked(reciterRegistry.fetchManifest).mockResolvedValue({
    id: "reciter",
    version: 1,
    type: "clips",
    files: {
      [FIRST]: { url: "a", duration: SECONDS, size: 1 },
      [LAST]: { url: "b", duration: SECONDS, size: 1 },
    },
  });
});
afterEach(async () => {
  await athkarPlayer.stop();
  jest.useRealTimers();
  jest.clearAllMocks();
});

describe("the timer with the athkar", () => {
  test("counts while a dhikr sounds, and rests while it pauses", async () => {
    await lastPlaying();
    expect(timers().playing).toBe(true);

    audioEngineFake.state(AUDIO_STATE.PAUSED);
    expect(timers().playing).toBe(false);
  });

  test("fades the sound over the last dhikr's last seconds", async () => {
    await lastPlaying();
    timers().setItemEnd(TIMER_ITEM.ATHKAR);

    audioEngineFake.progress(SECONDS - TIMER_FADE.MS / 2000, SECONDS);
    await jest.advanceTimersByTimeAsync(0);

    expect(audioEngineFake.commands.at(-1)).toBe("volume:0.5");
  });

  test("leaves the sound whole before the last dhikr", async () => {
    await athkarPlayer.startAndJumpTo(FIRST);
    audioEngineFake.state(AUDIO_STATE.PLAYING);
    timers().setItemEnd(TIMER_ITEM.ATHKAR);

    audioEngineFake.progress(SECONDS - 1, SECONDS);
    await jest.advanceTimersByTimeAsync(0);

    expect(audioEngineFake.commands.some((c) => c.startsWith("volume:"))).toBe(false);
  });

  test("gives the sound back when the lock screen moves to an earlier dhikr", async () => {
    await lastPlaying();
    timers().setItemEnd(TIMER_ITEM.ATHKAR);
    audioEngineFake.progress(SECONDS - TIMER_FADE.MS / 2000, SECONDS);
    await jest.advanceTimersByTimeAsync(0);

    audioEngineFake.track(0, AUDIO_CAUSE.OUTSIDE);
    await jest.advanceTimersByTimeAsync(0);

    expect(audioEngineFake.commands.at(-1)).toBe("volume:1");
  });

  test("ends with the session's end", async () => {
    await lastPlaying();
    timers().setItemEnd(TIMER_ITEM.ATHKAR);

    audioEngineFake.progress(SECONDS - 1, SECONDS);
    // The file loops back to its start: the session's last recitation is done.
    audioEngineFake.progress(0.1, SECONDS);
    await jest.advanceTimersByTimeAsync(0);

    expect(timers().timer).toBeNull();
  });

  test("keeps a length for the next audio when the session ends", async () => {
    await lastPlaying();
    timers().setMinutes(30, TIMER_ITEM.ATHKAR);

    await athkarPlayer.stop();

    expect(timers().playing).toBe(false);
    expect(timers().timer).not.toBeNull();
  });
});
