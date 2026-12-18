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
const mockEvent = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: (...args: unknown[]) => mockEvent(...args),
    create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }),
  },
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { AUDIO_COMMAND, AUDIO_OWNER } from "@/constants/AudioEngine";
import { AUDIO_LOG_OPERATION } from "@/constants/logEvents/audio";
import { LOG_EVENT } from "@/constants/LogEvents";
import { audioEngine } from "@/services/audio/audioEngine";
import { athkarPlayer } from "@/services/athkar-player";
import { reciterRegistry } from "@/services/athkar-reciter-registry";
import { useAthkarStore } from "@/stores/athkar";
import { audioEngineFake } from "@/test-helpers/audioEngineFake";
import { PLAYER_STATE } from "@/types/athkar-audio";
/* eslint-enable import/first */

const ID = "1";
/** An order no audio map holds, so the dhikr's file is keyed by its id. */
const UNMAPPED_ORDER = 9999;
const state = () => useAthkarStore.getState();

/** A session of one dhikr whose reciter has its file. */
const withOneDhikr = () => {
  useAthkarStore.setState({
    morningAthkarList: [
      { id: ID, title: "", text: "", count: 3, type: ATHKAR_TYPE.MORNING, order: UNMAPPED_ORDER },
    ],
  });
  jest.mocked(reciterRegistry.fetchManifest).mockResolvedValue({
    id: "reciter",
    version: 1,
    type: "clips",
    files: { [ID]: { url: "u", duration: 1, size: 1 } },
  });
};

beforeEach(() => {
  audioEngineFake.reset();
  useAthkarStore.setState({
    currentType: ATHKAR_TYPE.MORNING,
    morningAthkarList: [],
    playerState: PLAYER_STATE.IDLE,
    loadingAthkarId: null,
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe("starting audio on a dhikr", () => {
  test("a queue that fails to build leaves the player idle, with no dhikr loading", async () => {
    const error = new Error("no queue");
    jest.spyOn(athkarPlayer, "buildQueue").mockRejectedValue(error);
    await expect(athkarPlayer.startAndJumpTo(ID)).resolves.toBeUndefined();
    expect(mockEvent).toHaveBeenCalledWith(
      LOG_EVENT.AUDIO_OPERATION_FAILED,
      {
        operation: AUDIO_LOG_OPERATION.START_AND_JUMP,
      },
      error
    );
    expect(state().playerState).toBe(PLAYER_STATE.IDLE);
    expect(state().loadingAthkarId).toBeNull();
  });

  test("a start after a failed one runs", async () => {
    const build = jest.spyOn(athkarPlayer, "buildQueue").mockRejectedValue(new Error("no queue"));
    await athkarPlayer.startAndJumpTo(ID);
    await athkarPlayer.startAndJumpTo(ID);
    expect(build).toHaveBeenCalledTimes(2);
  });

  test("a queue that fails part-built is removed from the player", async () => {
    withOneDhikr();
    audioEngineFake.fail("load", new Error("no load"));
    await athkarPlayer.startAndJumpTo(ID);
    expect(audioEngineFake.commands).toContain("load");
    expect(audioEngineFake.queue()).toBeNull();
    expect(audioEngine.current()).toBeNull();
    expect(state().playerState).toBe(PLAYER_STATE.IDLE);
  });

  test("a track the player cannot start leaves the player idle, with no dhikr loading", async () => {
    withOneDhikr();
    const error = new Error("no start");
    audioEngineFake.fail("jump", error);
    mockEvent.mockImplementationOnce(() => {
      throw new Error("logger failed");
    });
    await athkarPlayer.startAndJumpTo(ID);
    expect(mockEvent).toHaveBeenCalledWith(
      LOG_EVENT.AUDIO_TRACK_FAILED,
      {
        owner: AUDIO_OWNER.ATHKAR,
        track: 1,
      },
      error
    );
    expect(audioEngineFake.commands).toContain("clear");
    expect(audioEngineFake.queue()).toBeNull();
    expect(state().playerState).toBe(PLAYER_STATE.IDLE);
    expect(state().loadingAthkarId).toBeNull();
  });

  test("a start stopped while it waits leaves the start after it playing", async () => {
    withOneDhikr();
    const land = audioEngineFake.hold("play");
    const older = athkarPlayer.startAndJumpTo(ID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await athkarPlayer.stop();
    await athkarPlayer.startAndJumpTo(ID);

    land();
    await older;

    expect(audioEngineFake.queue()).not.toBeNull();
    expect(state().currentAthkarId).toBe(ID);
    await athkarPlayer.stop();
  });

  test("a dhikr with no audio leaves the player idle, with no dhikr loading", async () => {
    await athkarPlayer.startAndJumpTo(ID);
    expect(state().playerState).toBe(PLAYER_STATE.IDLE);
    expect(state().loadingAthkarId).toBeNull();
  });
});

describe("the system's media card", () => {
  test("its Stop runs the app's own Stop", async () => {
    withOneDhikr();
    await athkarPlayer.startAndJumpTo(ID);
    const stop = jest.spyOn(athkarPlayer, "stop");

    audioEngineFake.press(AUDIO_COMMAND.STOP);
    await new Promise(process.nextTick);

    expect(stop).toHaveBeenCalledTimes(1);
    expect(audioEngineFake.queue()).toBeNull();
    expect(state().playerState).toBe(PLAYER_STATE.IDLE);
  });
});
