import { Platform } from "react-native";
import type { TAudioOutputType } from "react-native-nitro-player";
import type * as NitroMock from "react-native-nitro-player/mock";

import {
  AUDIO_CAUSE,
  AUDIO_NORMAL_RATE,
  AUDIO_OUTPUT_KIND,
  AUDIO_OWNER,
  AUDIO_REPEAT,
  AUDIO_STATE,
  type AudioCause,
  type AudioOutputKind,
  type AudioState,
} from "@/constants/AudioEngine";
import { PlatformType } from "@/enums/app";
import type {
  AudioEngine,
  AudioEvents,
  AudioOutput,
  AudioTrack,
} from "@/services/audio/audioEngine";
import type * as Fake from "@/test-helpers/audioEngineFake";

jest.mock("react-native-nitro-player", () => jest.requireActual("react-native-nitro-player/mock"));
const mockLog = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
jest.mock("@/utils/appLogger", () => ({ AppLogger: { create: () => mockLog } }));

// One driver per engine: the real one on the library's mock, and the fake.
// The contract runs over both; "the engine on the library" is real-only.
type Held = "load" | "jump";
type Driver = {
  engine: AudioEngine;
  // The player reports a change, as the library would.
  track: (index: number, cause?: AudioCause) => void;
  state: (state: AudioState, cause?: AudioCause) => void;
  progress: (position: number, duration: number, seeked?: boolean) => void;
  // The player's next answer to this call waits for the returned release.
  hold: (command: Held) => () => void;
  // The player's next jump fails.
  failJump: (error: Error) => void;
  // What the player was told, in order: load, play, pause, jump:<index>,
  // seek, repeat, rate, clear (a queue deleted).
  commands: () => string[];
  // The system reports where the sound plays.
  route: (outputs: AudioOutput[]) => void;
  // The sound moves with no report, as before the library listened.
  reroute: (outputs: AudioOutput[]) => void;
  // How often the system's output picker opened.
  picks: () => number;
};

type Nitro = typeof NitroMock;
type Listener = (...args: unknown[]) => void;

const NITRO_REASON: Record<AudioCause, string> = {
  [AUDIO_CAUSE.END]: "end",
  [AUDIO_CAUSE.ERROR]: "error",
  [AUDIO_CAUSE.SKIP]: "skip",
  [AUDIO_CAUSE.REPEAT]: "repeat",
  [AUDIO_CAUSE.USER]: "user_action",
};

const loadNitro = (): { nitro: Nitro; engine: AudioEngine } => {
  let nitro!: Nitro;
  let engine!: AudioEngine;
  jest.isolateModules(() => {
    nitro = jest.requireMock("react-native-nitro-player");
    engine = jest.requireActual("@/services/audio/audioEngine").audioEngine;
  });
  let playlists = 0;
  nitro.PlayerQueue.createPlaylist.mockImplementation(async () => `p${++playlists}`);
  return { nitro, engine };
};

const listenerOf = (on: jest.Mock): Listener => on.mock.calls.at(-1)?.[0];

// A library output type for each app kind, for the system's reports.
const NITRO_OUTPUT: Record<AudioOutputKind, TAudioOutputType> = {
  [AUDIO_OUTPUT_KIND.DEVICE]: "built_in_speaker",
  [AUDIO_OUTPUT_KIND.HEADPHONES]: "wired_headphones",
  [AUDIO_OUTPUT_KIND.BLUETOOTH]: "bluetooth",
  [AUDIO_OUTPUT_KIND.AIRPLAY]: "airplay",
  [AUDIO_OUTPUT_KIND.CAR]: "car_audio",
  [AUDIO_OUTPUT_KIND.SCREEN]: "hdmi",
  [AUDIO_OUTPUT_KIND.OTHER]: "unknown",
};

// The id the engine gave a track of its latest queue.
const trackId = (nitro: Nitro, index: number): string =>
  nitro.PlayerQueue.addTracksToPlaylist.mock.calls.at(-1)?.[1][index].id ?? "";

const heldUntil = (fn: jest.Mock): (() => void) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  fn.mockImplementationOnce(() => gate);
  return () => release();
};

const realDriver = (): Driver & { nitro: Nitro } => {
  const { nitro, engine } = loadNitro();
  const { TrackPlayer, PlayerQueue } = nitro;
  return {
    nitro,
    engine,
    track: (index, cause) =>
      listenerOf(TrackPlayer.onChangeTrack)(
        { id: trackId(nitro, index) },
        cause && NITRO_REASON[cause]
      ),
    state: (state, cause) =>
      listenerOf(TrackPlayer.onPlaybackStateChange)(state, cause && NITRO_REASON[cause]),
    progress: (position, duration, seeked = false) =>
      listenerOf(TrackPlayer.onPlaybackProgressChange)(position, duration, seeked),
    hold: (command) =>
      heldUntil(command === "load" ? PlayerQueue.loadPlaylist : TrackPlayer.playSong),
    failJump: (error) => TrackPlayer.playSong.mockRejectedValueOnce(error),
    commands: () => {
      const named: [jest.Mock, (args: unknown[]) => string][] = [
        [TrackPlayer.play, () => "play"],
        [TrackPlayer.pause, () => "pause"],
        [TrackPlayer.playSong, ([id]) => `jump:${String(id).split(":")[1]}`],
        [PlayerQueue.loadPlaylist, () => "load"],
        [TrackPlayer.seek, () => "seek"],
        [TrackPlayer.setRepeatMode, () => "repeat"],
        [TrackPlayer.setPlaybackSpeed, () => "rate"],
        [PlayerQueue.deletePlaylist, () => "clear"],
      ];
      return named
        .flatMap(([fn, name]) =>
          fn.mock.calls.map((args, i) => ({ at: fn.mock.invocationCallOrder[i], name: name(args) }))
        )
        .sort((a, b) => a.at - b.at)
        .map(({ name }) => name);
    },
    route: (outputs) => {
      const reported = outputs.map(({ id, name, kind }) => ({
        id,
        name,
        type: NITRO_OUTPUT[kind],
      }));
      nitro.AudioDevices.getCurrentOutputs.mockReturnValue(reported);
      listenerOf(nitro.AudioDevices.onOutputsChange)?.(reported, "route_changed");
    },
    reroute: (outputs) =>
      nitro.AudioDevices.getCurrentOutputs.mockReturnValue(
        outputs.map(({ id, name, kind }) => ({ id, name, type: NITRO_OUTPUT[kind] }))
      ),
    picks: () => nitro.AudioRoutePicker.showRoutePicker.mock.calls.length,
  };
};

const fakeDriver = (): Driver => {
  let fake!: typeof Fake;
  jest.isolateModules(() => {
    fake = jest.requireActual("@/test-helpers/audioEngineFake");
  });
  const { audioEngineFake } = fake;
  return {
    engine: fake.audioEngine,
    track: audioEngineFake.track,
    state: audioEngineFake.state,
    progress: audioEngineFake.progress,
    hold: audioEngineFake.hold,
    failJump: (error) => audioEngineFake.fail("jump", error),
    // The fake names a command with its value; the contract needs the name.
    commands: () =>
      audioEngineFake.commands.map((c) => (c.startsWith("jump:") ? c : c.split(":")[0])),
    route: audioEngineFake.route,
    reroute: audioEngineFake.reroute,
    picks: audioEngineFake.picks,
  };
};

const TRACKS: AudioTrack[] = ["a", "b", "c"].map((name) => ({
  url: `https://cdn.test/${name}.mp3`,
  title: name,
}));

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe.each([
  ["the engine", realDriver],
  ["the fake", fakeDriver],
])("the audio engine contract: %s", (_name, makeDriver) => {
  let driver: Driver;
  beforeEach(() => {
    jest.clearAllMocks();
    driver = makeDriver();
  });

  // A queue the owner loaded and started.
  const playing = async (events: AudioEvents = {}) => {
    const quran = driver.engine.channel(AUDIO_OWNER.QURAN, events);
    await quran.acquire();
    await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
    await quran.play();
    return quran;
  };

  // A queue whose track 1 failed, after the engine's pause landed.
  const failedAtOne = async (events: AudioEvents = {}) => {
    const quran = await playing(events);
    await quran.jumpTo(1);
    driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
    await settle();
    return quran;
  };

  describe("ownership", () => {
    it("waits for the outgoing owner's teardown before handing over", async () => {
      const order: string[] = [];
      const athkar = driver.engine.channel(AUDIO_OWNER.ATHKAR, {
        onEvict: async () => {
          await Promise.resolve();
          order.push("athkar torn down");
        },
      });
      const quran = driver.engine.channel(AUDIO_OWNER.QURAN, {});

      await athkar.acquire();
      await quran.acquire();
      order.push("quran owns");

      expect(order).toEqual(["athkar torn down", "quran owns"]);
      expect(quran.owns()).toBe(true);
      expect(athkar.owns()).toBe(false);
      expect(driver.engine.current()).toBe(AUDIO_OWNER.QURAN);
    });

    it("hands over when the outgoing owner's teardown throws", async () => {
      const athkar = driver.engine.channel(AUDIO_OWNER.ATHKAR, {
        onEvict: async () => {
          throw new Error("teardown failed");
        },
      });
      const quran = driver.engine.channel(AUDIO_OWNER.QURAN, {});
      await athkar.acquire();

      await quran.acquire();

      expect(quran.owns()).toBe(true);
    });

    it("does not evict an owner that acquires again", async () => {
      const onEvict = jest.fn();
      const athkar = driver.engine.channel(AUDIO_OWNER.ATHKAR, { onEvict });
      await athkar.acquire();
      await athkar.acquire();

      expect(onEvict).not.toHaveBeenCalled();
    });

    it("tells every other owner when one takes the player", async () => {
      const onOtherAcquire = jest.fn();
      driver.engine.channel(AUDIO_OWNER.QURAN, { onOtherAcquire });
      await driver.engine.channel(AUDIO_OWNER.ATHKAR, {}).acquire();

      expect(onOtherAcquire).toHaveBeenCalledTimes(1);
    });

    it("lets go only for the owner", async () => {
      const athkar = driver.engine.channel(AUDIO_OWNER.ATHKAR, {});
      const quran = driver.engine.channel(AUDIO_OWNER.QURAN, {});
      await athkar.acquire();

      quran.release();
      expect(athkar.owns()).toBe(true);
      athkar.release();
      expect(driver.engine.current()).toBeNull();
    });

    it("sends the player's events to the owner only", async () => {
      const athkarState = jest.fn();
      const quranState = jest.fn();
      driver.engine.channel(AUDIO_OWNER.ATHKAR, { onState: athkarState });
      await playing({ onState: quranState });

      driver.state(AUDIO_STATE.PLAYING);

      expect(quranState).toHaveBeenCalledWith(AUDIO_STATE.PLAYING, undefined);
      expect(athkarState).not.toHaveBeenCalled();
    });
  });

  describe("a load", () => {
    it("is superseded by a newer load, which keeps the player", async () => {
      const quran = driver.engine.channel(AUDIO_OWNER.QURAN, {});
      await quran.acquire();

      const older = quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
      const newer = quran.load(TRACKS.slice(0, 1), { repeat: AUDIO_REPEAT.OFF });

      expect(await older).toBe(false);
      expect(await newer).toBe(true);
    });

    it("is superseded when another owner takes the player", async () => {
      const quran = driver.engine.channel(AUDIO_OWNER.QURAN, {});
      await quran.acquire();

      const load = quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
      await driver.engine.channel(AUDIO_OWNER.PREVIEW, {}).acquire();

      expect(await load).toBe(false);
    });

    it("passes on a track change of its own queue before it resolves", async () => {
      const onTrack = jest.fn();
      const quran = driver.engine.channel(AUDIO_OWNER.QURAN, { onTrack });
      await quran.acquire();
      const grant = driver.hold("load");
      const load = quran.load(TRACKS, { startAt: 1, repeat: AUDIO_REPEAT.OFF });
      await settle();

      driver.track(1, AUDIO_CAUSE.USER);
      grant();

      expect(await load).toBe(true);
      expect(onTrack).toHaveBeenCalledWith(1, AUDIO_CAUSE.USER);
    });
  });

  describe("state and progress", () => {
    it("from a queue a load replaced do not reach the owner", async () => {
      const onState = jest.fn();
      const onProgress = jest.fn();
      const quran = await playing({ onState, onProgress });
      await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
      const before = driver.commands();

      // The old queue's last words arrive after the new one is loaded.
      driver.progress(40, 60);
      driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
      await settle();

      expect(onState).not.toHaveBeenCalled();
      expect(onProgress).not.toHaveBeenCalled();
      expect(driver.commands()).toEqual(before);

      await quran.play();
      driver.state(AUDIO_STATE.PLAYING);
      expect(onState).toHaveBeenCalledWith(AUDIO_STATE.PLAYING, undefined);
    });

    it.each([0.75, 1.5])("carry the owner's speed in each progress: %s", async (rate) => {
      const onProgress = jest.fn();
      const quran = await playing({ onProgress });
      await quran.setRate(rate);
      driver.state(AUDIO_STATE.PLAYING);

      driver.progress(20, 60);

      expect(onProgress).toHaveBeenLastCalledWith(20, 60, false, rate);
    });

    it("carry the normal speed for an owner that set none", async () => {
      const onProgress = jest.fn();
      await playing({ onProgress });
      driver.state(AUDIO_STATE.PLAYING);

      driver.progress(20, 60);

      expect(onProgress).toHaveBeenLastCalledWith(20, 60, false, AUDIO_NORMAL_RATE);
    });

    it("reach the owner once the new queue's first track sounds", async () => {
      const onState = jest.fn();
      const quran = await playing({ onState });
      await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });

      driver.track(0, AUDIO_CAUSE.USER);
      driver.state(AUDIO_STATE.PLAYING);

      expect(onState).toHaveBeenCalledWith(AUDIO_STATE.PLAYING, undefined);
    });

    it("tell the end of the queue once", async () => {
      const onState = jest.fn();
      const quran = await playing({ onState });

      driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
      driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
      expect(onState).toHaveBeenCalledTimes(1);

      await quran.play();
      driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);
      expect(onState).toHaveBeenCalledTimes(2);
    });

    it("tell the end again after a play from outside the app", async () => {
      const onState = jest.fn();
      await playing({ onState });
      driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);

      // The lock screen plays the ended queue again; no track change comes.
      driver.state(AUDIO_STATE.PLAYING);
      driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.END);

      expect(onState.mock.calls).toEqual([
        [AUDIO_STATE.STOPPED, AUDIO_CAUSE.END],
        [AUDIO_STATE.PLAYING, undefined],
        [AUDIO_STATE.STOPPED, AUDIO_CAUSE.END],
      ]);
    });
  });

  describe("the commands", () => {
    it("of a load over a queue and a clear", async () => {
      const quran = await playing();
      const from = driver.commands().length;

      await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
      await quran.clear();

      expect(driver.commands().slice(from)).toEqual([
        "clear",
        "load",
        "repeat",
        "rate",
        "pause",
        "clear",
      ]);
    });

    it("stop the sound before a clear deletes the queue", async () => {
      const quran = await playing();

      await quran.clear();

      expect(driver.commands().slice(-2)).toEqual(["pause", "clear"]);
    });
  });

  describe("track changes", () => {
    it("report the index of the track now sounding", async () => {
      const onTrack = jest.fn();
      await playing({ onTrack });

      driver.track(2, AUDIO_CAUSE.SKIP);

      expect(onTrack).toHaveBeenCalledWith(2, AUDIO_CAUSE.SKIP);
    });

    it("report a track that played out as END", async () => {
      const onTrack = jest.fn();
      await playing({ onTrack });

      driver.track(1, AUDIO_CAUSE.END);

      expect(onTrack).toHaveBeenCalledWith(1, AUDIO_CAUSE.END);
    });
  });

  // A change on iOS comes as a skip even when the track played out, so the
  // progress trail tells the two apart.
  describe("a track that played out", () => {
    const changeAfter = async (peak: number, duration: number, seekTo?: number) => {
      const onTrack = jest.fn();
      await playing({ onTrack });
      driver.state(AUDIO_STATE.PLAYING);
      driver.progress(peak, duration);
      if (seekTo !== undefined) driver.progress(seekTo, duration, true);
      driver.track(1, AUDIO_CAUSE.SKIP);
      return onTrack.mock.calls[0];
    };

    it("is told by a skip from the tail of a short track", async () => {
      expect(await changeAfter(179.2, 180)).toEqual([1, AUDIO_CAUSE.END]);
    });

    it("is not a skip from the middle", async () => {
      expect(await changeAfter(42, 180)).toEqual([1, AUDIO_CAUSE.SKIP]);
    });

    it("allows for slower ticks past an hour", async () => {
      expect(await changeAfter(3997, 4000)).toEqual([1, AUDIO_CAUSE.END]);
    });

    it("allows for slower ticks still past two hours", async () => {
      expect(await changeAfter(8393, 8400)).toEqual([1, AUDIO_CAUSE.END]);
    });

    it("keeps the short-track slack for a short track", async () => {
      expect(await changeAfter(173, 180)).toEqual([1, AUDIO_CAUSE.SKIP]);
    });

    it("is not told by a trail a seek went back from", async () => {
      expect(await changeAfter(179.2, 180, 30)).toEqual([1, AUDIO_CAUSE.SKIP]);
    });

    it("is not told by progress from before the queue played", async () => {
      const onTrack = jest.fn();
      await playing({ onTrack });
      driver.progress(179.5, 180);
      driver.track(1, AUDIO_CAUSE.SKIP);

      expect(onTrack).toHaveBeenCalledWith(1, AUDIO_CAUSE.SKIP);
    });
  });

  describe("an error", () => {
    it("pauses, holds the player's moves, and plays the failed track again", async () => {
      const onState = jest.fn();
      const onTrack = jest.fn();
      const quran = await playing({ onState, onTrack });
      await quran.jumpTo(1);
      driver.track(1, AUDIO_CAUSE.USER);
      onTrack.mockClear();

      driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
      // The player moves on to the next track by itself before the pause
      // lands; the owner never hears it.
      driver.track(2, AUDIO_CAUSE.USER);
      driver.state(AUDIO_STATE.PLAYING);
      await settle();

      expect(onState).toHaveBeenLastCalledWith(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
      expect(onTrack).not.toHaveBeenCalled();
      expect(driver.commands().at(-1)).toBe("pause");

      await quran.play();
      expect(driver.commands().slice(-2)).toEqual(["jump:1", "play"]);
    });

    it("is forgotten by a jump", async () => {
      const quran = await failedAtOne();

      await quran.jumpTo(2);
      await quran.play();

      expect(driver.commands().slice(-2)).toEqual(["jump:2", "play"]);
    });

    it("lets the jump's own track change and playing through", async () => {
      const onState = jest.fn();
      const onTrack = jest.fn();
      const quran = await failedAtOne({ onState, onTrack });

      const jump = quran.jumpTo(2);
      driver.track(2, AUDIO_CAUSE.USER);
      driver.state(AUDIO_STATE.BUFFERING);
      driver.state(AUDIO_STATE.PLAYING);
      await jump;

      expect(onTrack).toHaveBeenLastCalledWith(2, AUDIO_CAUSE.USER);
      expect(onState).toHaveBeenLastCalledWith(AUDIO_STATE.PLAYING, undefined);
    });

    it("lets the replay's own track change and playing through", async () => {
      const onState = jest.fn();
      const onTrack = jest.fn();
      const quran = await failedAtOne({ onState, onTrack });

      const play = quran.play();
      driver.track(1, AUDIO_CAUSE.USER);
      driver.state(AUDIO_STATE.PLAYING);
      await play;

      expect(onTrack).toHaveBeenLastCalledWith(1, AUDIO_CAUSE.USER);
      expect(onState).toHaveBeenLastCalledWith(AUDIO_STATE.PLAYING, undefined);
    });

    it("is kept when the replay fails", async () => {
      const quran = await failedAtOne();
      driver.failJump(new Error("no jump"));

      await expect(quran.play()).rejects.toThrow("no jump");
      const after = driver.commands().length;
      await quran.play();

      expect(driver.commands().slice(after)).toEqual(["jump:1", "play"]);
    });

    it("is kept when a jump fails", async () => {
      const quran = await failedAtOne();
      driver.failJump(new Error("no jump"));

      await expect(quran.jumpTo(2)).rejects.toThrow("no jump");
      const after = driver.commands().length;
      await quran.play();

      expect(driver.commands().slice(after)).toEqual(["jump:1", "play"]);
    });

    it("is undone by a play from outside the app", async () => {
      const onState = jest.fn();
      const onTrack = jest.fn();
      await failedAtOne({ onState, onTrack });

      // The lock screen or a headset resumes the track the library moved on to.
      driver.state(AUDIO_STATE.PLAYING);
      await settle();

      expect(driver.commands().slice(-2)).toEqual(["jump:1", "play"]);
      expect(onState).toHaveBeenLastCalledWith(AUDIO_STATE.PLAYING, undefined);
      driver.track(1, AUDIO_CAUSE.USER);
      expect(onTrack).toHaveBeenLastCalledWith(1, AUDIO_CAUSE.USER);
    });

    it("is replayed by itself once, then waits for the owner", async () => {
      const onState = jest.fn();
      const quran = await failedAtOne({ onState });
      // After an error the library moves on and plays; its PLAYING can land
      // after the engine's pause, where it reads as a play from outside.
      driver.state(AUDIO_STATE.PLAYING);
      await settle();
      driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);
      await settle();
      const from = driver.commands().length;
      onState.mockClear();

      driver.state(AUDIO_STATE.PLAYING);
      await settle();

      expect(driver.commands().slice(from)).toEqual(["pause"]);
      expect(onState).not.toHaveBeenCalled();

      await quran.play();
      expect(driver.commands().slice(-2)).toEqual(["jump:1", "play"]);
    });

    it("leaves a player another owner took during the replay", async () => {
      const quran = await failedAtOne();
      const grant = driver.hold("jump");
      const play = quran.play();
      await settle();

      await driver.engine.channel(AUDIO_OWNER.ATHKAR, {}).acquire();
      grant();
      await play;

      expect(driver.commands().at(-1)).not.toBe("play");
    });
  });

  describe("a command from a service that does not own the player", () => {
    it("does nothing", async () => {
      const athkar = driver.engine.channel(AUDIO_OWNER.ATHKAR, {});
      const quran = driver.engine.channel(AUDIO_OWNER.QURAN, {});
      await quran.acquire();
      await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
      const before = driver.commands();

      await athkar.play();
      await athkar.pause();
      await athkar.jumpTo(1);
      await athkar.seek(4);
      await athkar.setRepeat(AUDIO_REPEAT.TRACK);
      await athkar.setRate(1.5);
      await athkar.clear();

      expect(await athkar.load(TRACKS, { repeat: AUDIO_REPEAT.OFF })).toBe(false);
      expect(driver.commands()).toEqual(before);
      expect(quran.owns()).toBe(true);
    });
  });

  it("sets the repeat with no queue loaded", async () => {
    const quran = driver.engine.channel(AUDIO_OWNER.QURAN, {});
    await quran.acquire();

    await quran.setRepeat(AUDIO_REPEAT.TRACK);

    expect(driver.commands()).toContain("repeat");
  });

  describe("the sound output", () => {
    const PHONE: AudioOutput = { id: "speaker", name: "Speaker", kind: AUDIO_OUTPUT_KIND.DEVICE };
    const TV: AudioOutput = { id: "tv-1", name: "Living Room", kind: AUDIO_OUTPUT_KIND.AIRPLAY };
    afterEach(() => {
      Platform.OS = PlatformType.IOS;
    });

    it("reports where the sound plays", () => {
      driver.route([TV]);

      expect(driver.engine.outputs()).toEqual([TV]);
    });

    it("tells each listener of a change until it stops listening", () => {
      const first = jest.fn();
      const second = jest.fn();
      const stop = driver.engine.onOutputs(first);
      driver.engine.onOutputs(second);

      driver.route([TV]);
      stop();
      driver.route([PHONE]);

      expect(first.mock.calls).toEqual([[[TV]]]);
      expect(second.mock.calls).toEqual([[[TV]], [[PHONE]]]);
    });

    it("keeps telling the other listeners when one throws", () => {
      const later = jest.fn();
      driver.engine.onOutputs(() => {
        throw new Error("broken listener");
      });
      driver.engine.onOutputs(later);

      driver.route([TV]);

      expect(later).toHaveBeenCalledWith([TV]);
    });

    it("hands the player over when a listener throws on the outputs read again", async () => {
      const later = jest.fn();
      driver.engine.onOutputs(() => {
        throw new Error("broken listener");
      });
      driver.engine.onOutputs(later);
      driver.reroute([TV]);

      await driver.engine.channel(AUDIO_OWNER.QURAN, {}).acquire();

      expect(driver.engine.current()).toBe(AUDIO_OWNER.QURAN);
      expect(later).toHaveBeenCalledWith([TV]);
    });

    it("keeps one array while the outputs stay the same", async () => {
      driver.route([TV]);
      const first = driver.engine.outputs();

      driver.route([{ ...TV }]);
      await driver.engine.channel(AUDIO_OWNER.QURAN, {}).acquire();

      expect(driver.engine.outputs()).toBe(first);
    });

    it("reads the outputs again when a service takes the player", async () => {
      const listener = jest.fn();
      driver.engine.onOutputs(listener);
      driver.reroute([TV]);

      await driver.engine.channel(AUDIO_OWNER.QURAN, {}).acquire();

      expect(listener.mock.calls).toEqual([[[TV]]]);
      expect(driver.engine.outputs()).toEqual([TV]);
    });

    it("reads the outputs again when the audio starts playing", async () => {
      await playing();
      const listener = jest.fn();
      driver.engine.onOutputs(listener);
      driver.reroute([TV]);

      driver.state(AUDIO_STATE.PLAYING);

      expect(listener.mock.calls).toEqual([[[TV]]]);
    });

    it("tells no listener when the outputs read again are the same", async () => {
      driver.route([TV]);
      const listener = jest.fn();
      driver.engine.onOutputs(listener);

      await playing();
      driver.state(AUDIO_STATE.PLAYING);

      expect(listener).not.toHaveBeenCalled();
    });

    it("opens the system's picker on iOS", () => {
      Platform.OS = PlatformType.IOS;

      expect(driver.engine.canPickOutput()).toBe(true);
      driver.engine.pickOutput();
      expect(driver.picks()).toBe(1);
    });

    it("has no picker on Android", () => {
      Platform.OS = PlatformType.ANDROID;

      expect(driver.engine.canPickOutput()).toBe(false);
      driver.engine.pickOutput();
      expect(driver.picks()).toBe(0);
    });
  });
});

describe("the engine on the library", () => {
  let nitro: Nitro;
  let engine: AudioEngine;
  let driver: ReturnType<typeof realDriver>;
  beforeEach(() => {
    jest.clearAllMocks();
    driver = realDriver();
    ({ nitro, engine } = driver);
  });

  describe("its start", () => {
    it("deletes the playlists saved by an earlier launch before any load", async () => {
      nitro.PlayerQueue.getAllPlaylists.mockReturnValue([
        { id: "old-1", name: "quran", tracks: [] },
        { id: "old-2", name: "athkar", tracks: [] },
      ]);
      const quran = engine.channel(AUDIO_OWNER.QURAN, {});
      await quran.acquire();
      await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });

      const deleted = nitro.PlayerQueue.deletePlaylist.mock;
      expect(deleted.calls.slice(0, 2)).toEqual([["old-1"], ["old-2"]]);
      expect(deleted.invocationCallOrder[1]).toBeLessThan(
        nitro.PlayerQueue.createPlaylist.mock.invocationCallOrder[0]
      );
    });

    it("runs once a launch", async () => {
      const quran = engine.channel(AUDIO_OWNER.QURAN, {});
      const athkar = engine.channel(AUDIO_OWNER.ATHKAR, {});
      await Promise.all([quran.acquire(), athkar.acquire()]);
      await quran.acquire();

      expect(nitro.PlayerQueue.getAllPlaylists).toHaveBeenCalledTimes(1);
      expect(nitro.TrackPlayer.configure).toHaveBeenCalledTimes(1);
      expect(nitro.TrackPlayer.onChangeTrack).toHaveBeenCalledTimes(1);
    });

    it("is tried again after it fails", async () => {
      nitro.TrackPlayer.configure.mockRejectedValueOnce(new Error("no session"));
      const quran = engine.channel(AUDIO_OWNER.QURAN, {});

      await expect(quran.acquire()).rejects.toThrow("no session");
      await quran.acquire();
      expect(quran.owns()).toBe(true);
    });
  });

  describe("a load", () => {
    it("starts at the given track, in the given repeat, at the owner's rate", async () => {
      const quran = engine.channel(AUDIO_OWNER.QURAN, {});
      await quran.acquire();
      await quran.setRate(1.25);

      await quran.load(TRACKS, { startAt: 2, repeat: AUDIO_REPEAT.QUEUE });

      expect(nitro.PlayerQueue.loadPlaylist).toHaveBeenCalledWith("p1", 2);
      expect(nitro.TrackPlayer.setRepeatMode).toHaveBeenLastCalledWith("Playlist");
      expect(nitro.TrackPlayer.setPlaybackSpeed).toHaveBeenLastCalledWith(1.25);
    });

    it("plays another owner's queue at normal speed", async () => {
      const athkar = engine.channel(AUDIO_OWNER.ATHKAR, {});
      await athkar.acquire();
      await athkar.setRate(1.5);
      const quran = engine.channel(AUDIO_OWNER.QURAN, {});
      await quran.acquire();

      await quran.load(TRACKS, { repeat: AUDIO_REPEAT.TRACK });

      expect(nitro.TrackPlayer.setPlaybackSpeed).toHaveBeenLastCalledWith(1);
      expect(nitro.TrackPlayer.setRepeatMode).toHaveBeenLastCalledWith("track");
    });

    it("replaces the queue before it", async () => {
      const quran = engine.channel(AUDIO_OWNER.QURAN, {});
      await quran.acquire();
      await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
      await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });

      expect(nitro.PlayerQueue.deletePlaylist).toHaveBeenCalledWith("p1");
      expect(nitro.PlayerQueue.deletePlaylist).not.toHaveBeenCalledWith("p2");
    });

    it("deletes a playlist it could not load, and fails", async () => {
      nitro.PlayerQueue.loadPlaylist.mockRejectedValueOnce(new Error("no load"));
      const athkar = engine.channel(AUDIO_OWNER.ATHKAR, {});
      await athkar.acquire();

      await expect(athkar.load(TRACKS, { repeat: AUDIO_REPEAT.TRACK })).rejects.toThrow("no load");
      expect(nitro.PlayerQueue.deletePlaylist).toHaveBeenCalledWith("p1");
    });

    it("deletes the playlist a newer load superseded", async () => {
      const quran = engine.channel(AUDIO_OWNER.QURAN, {});
      await quran.acquire();
      await Promise.all([
        quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF }),
        quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF }),
      ]);

      expect(nitro.PlayerQueue.deletePlaylist).toHaveBeenCalledWith("p1");
      expect(nitro.PlayerQueue.loadPlaylist).toHaveBeenCalledTimes(1);
      expect(nitro.PlayerQueue.loadPlaylist).toHaveBeenCalledWith("p2");
    });
  });

  it("clears the queue an evicted owner left", async () => {
    const quran = engine.channel(AUDIO_OWNER.QURAN, {});
    await quran.acquire();
    await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });

    await engine.channel(AUDIO_OWNER.ATHKAR, {}).acquire();

    expect(nitro.PlayerQueue.deletePlaylist).toHaveBeenCalledWith("p1");
  });

  it("drops a track change from a queue it replaced", async () => {
    const onTrack = jest.fn();
    const quran = engine.channel(AUDIO_OWNER.QURAN, { onTrack });
    await quran.acquire();
    await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
    const stale = trackId(nitro, 2);
    await quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });

    listenerOf(nitro.TrackPlayer.onChangeTrack)({ id: stale }, "end");

    expect(onTrack).not.toHaveBeenCalled();
  });

  it("stops a load another owner took the player from", async () => {
    const quran = engine.channel(AUDIO_OWNER.QURAN, {});
    await quran.acquire();
    const grant = driver.hold("load");
    const load = quran.load(TRACKS, { repeat: AUDIO_REPEAT.OFF });
    await settle();

    await engine.channel(AUDIO_OWNER.ATHKAR, {}).acquire();
    grant();

    expect(await load).toBe(false);
    expect(nitro.TrackPlayer.setRepeatMode).not.toHaveBeenCalled();
    expect(nitro.TrackPlayer.setPlaybackSpeed).not.toHaveBeenCalled();
  });

  it("logs a teardown that throws", async () => {
    await engine
      .channel(AUDIO_OWNER.ATHKAR, {
        onEvict: () => {
          throw new Error("teardown failed");
        },
      })
      .acquire();
    await engine.channel(AUDIO_OWNER.QURAN, {}).acquire();

    expect(mockLog.w).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringMatching(/^athkar teardown failed/)
    );
  });

  it("logs a command from a service that does not own the player", async () => {
    await engine.channel(AUDIO_OWNER.QURAN, {}).acquire();
    await engine.channel(AUDIO_OWNER.ATHKAR, {}).play();

    expect(mockLog.d).toHaveBeenCalledWith(
      expect.any(String),
      "athkar play ignored: quran owns the player"
    );
  });

  describe("the sound output", () => {
    it.each<[TAudioOutputType, AudioOutputKind]>([
      ["built_in_speaker", AUDIO_OUTPUT_KIND.DEVICE],
      ["built_in_earpiece", AUDIO_OUTPUT_KIND.DEVICE],
      ["wired_headphones", AUDIO_OUTPUT_KIND.HEADPHONES],
      ["usb", AUDIO_OUTPUT_KIND.HEADPHONES],
      ["bluetooth", AUDIO_OUTPUT_KIND.BLUETOOTH],
      ["airplay", AUDIO_OUTPUT_KIND.AIRPLAY],
      ["car_audio", AUDIO_OUTPUT_KIND.CAR],
      ["hdmi", AUDIO_OUTPUT_KIND.SCREEN],
      ["line_out", AUDIO_OUTPUT_KIND.OTHER],
      ["unknown", AUDIO_OUTPUT_KIND.OTHER],
    ])("names a %s output as %s", (type, kind) => {
      nitro.AudioDevices.getCurrentOutputs.mockReturnValue([{ id: "o", name: "Out", type }]);

      expect(engine.outputs()).toEqual([{ id: "o", name: "Out", kind }]);
    });

    it("listens to the library once for every listener", () => {
      engine.onOutputs(jest.fn());
      engine.onOutputs(jest.fn());

      expect(nitro.AudioDevices.onOutputsChange).toHaveBeenCalledTimes(1);
    });

    it("reads the outputs and listens again later when listening fails", () => {
      nitro.AudioDevices.onOutputsChange.mockImplementationOnce(() => {
        throw new Error("no session");
      });

      expect(engine.outputs()).toEqual([]);
      expect(mockLog.w).toHaveBeenCalledWith(expect.any(String), expect.stringMatching(/listen/));

      engine.onOutputs(jest.fn());
      expect(nitro.AudioDevices.onOutputsChange).toHaveBeenCalledTimes(2);
    });

    it("reports no outputs when the library cannot read them", () => {
      nitro.AudioDevices.getCurrentOutputs.mockImplementation(() => {
        throw new Error("no session");
      });

      expect(engine.outputs()).toEqual([]);
      expect(mockLog.w).toHaveBeenCalledWith(expect.any(String), expect.stringMatching(/outputs/));
    });
  });

  it("logs an error with the owner and the track", async () => {
    const quran = engine.channel(AUDIO_OWNER.QURAN, {});
    await quran.acquire();
    await quran.load(TRACKS, { startAt: 1, repeat: AUDIO_REPEAT.OFF });
    await quran.play();

    driver.state(AUDIO_STATE.STOPPED, AUDIO_CAUSE.ERROR);

    expect(mockLog.w).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringMatching(/^quran track 1 failed /)
    );
  });
});
