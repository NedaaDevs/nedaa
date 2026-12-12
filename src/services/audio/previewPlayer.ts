import { Asset } from "expo-asset";

import {
  AUDIO_CAUSE,
  AUDIO_OWNER,
  AUDIO_REPEAT,
  AUDIO_STATE,
  type AudioCause,
  type AudioState,
} from "@/constants/AudioEngine";
import { audioEngine } from "@/services/audio/audioEngine";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("athkar-audio");

type PreviewStatus = {
  playing: boolean;
  /** The play ended without a stop: it played out or lost the player. */
  didJustFinish: boolean;
  currentTime: number;
  duration: number;
  /** The caller's id for the play this status describes. */
  playId?: number;
};

const listeners = new Set<(status: PreviewStatus) => void>();

// The preview's queue on the player: 0 when none, else a number per load.
let loaded = 0;
let loads = 0;
let loadedPlayId: number | undefined;
let playing = false;
let currentTime = 0;
let duration = 0;
let reachedPlaying = false;
let finishing = false;
let commandTail: Promise<void> = Promise.resolve();
let latestRequest = 0;

const emitStatus = (didJustFinish = false): void => {
  const status: PreviewStatus = {
    playing,
    didJustFinish,
    currentTime,
    duration,
    playId: loadedPlayId,
  };
  listeners.forEach((listener) => {
    try {
      listener(status);
    } catch (error) {
      log.w("Preview", `preview listener failed: ${(error as Error)?.message}`);
    }
  });
};

// Serialize mutations of Nitro's global queue. Asset resolution happens before
// entering this chain so a slow extraction does not block stop/evict commands.
const runCommand = (command: () => Promise<void>): Promise<void> => {
  const result = commandTail.then(command, command);
  commandTail = result.catch(() => {});
  return result;
};

const teardown = async (notifyStopped: boolean): Promise<void> => {
  const hadPreview = loaded !== 0 || playing || currentTime > 0 || duration > 0;
  loaded = 0;
  loadedPlayId = undefined;
  playing = false;
  currentTime = 0;
  duration = 0;
  reachedPlaying = false;
  finishing = false;
  if (notifyStopped && hadPreview) emitStatus();
  await channel.clear().catch(() => {});
  channel.release();
};

// Another owner took the player, so the play ends as if it played out.
const evict = async (): Promise<void> => {
  if (loaded && !finishing) {
    playing = false;
    emitStatus(true);
  }
  await teardown(false);
};

const onState = (state: AudioState, cause?: AudioCause): void => {
  if (!loaded || finishing) return;

  if (state === AUDIO_STATE.PLAYING) {
    reachedPlaying = true;
    playing = true;
    emitStatus();
    return;
  }

  if (state === AUDIO_STATE.BUFFERING) {
    playing = false;
    emitStatus();
    return;
  }

  if (state === AUDIO_STATE.PAUSED) {
    // A pause before PLAYING belongs to the queue that Nitro just replaced.
    if (!reachedPlaying) return;
    playing = false;
    emitStatus();
    return;
  }

  if (state !== AUDIO_STATE.STOPPED) return;

  if (cause === AUDIO_CAUSE.END) {
    // Android can deliver the previous queue's end after preview ownership swaps.
    // A natural end cannot precede PLAYING for the current preview.
    if (!reachedPlaying) {
      log.w("Preview", "ignoring stale end before playback started");
      return;
    }
    finishing = true;
    reachedPlaying = false;
    playing = false;
    emitStatus(true);
    // A newer preview can load before this runs; its playlist stays.
    const ended = loaded;
    void runCommand(async () => {
      if (loaded === ended) await teardown(false);
    });
    return;
  }

  playing = false;
  emitStatus();
};

const onProgress = (position: number, totalDuration: number): void => {
  // Drop delayed progress from the queue replaced during ownership handoff.
  if (!loaded || !reachedPlaying || finishing) return;
  currentTime = position;
  duration = totalDuration;
  emitStatus();
};

const channel = audioEngine.channel(AUDIO_OWNER.PREVIEW, {
  onState,
  onProgress,
  onEvict: () => runCommand(evict),
});

const resolveSourceUri = async (source: string | number): Promise<string> => {
  if (typeof source === "string") return source;
  const asset = await Asset.fromModule(source).downloadAsync();
  return asset.localUri ?? asset.uri;
};

const loadPreview = async (
  url: string,
  request: number,
  playId: number | undefined
): Promise<void> => {
  await channel.acquire();
  if (request !== latestRequest) return;

  // Invalidate late events before pausing and replacing the current playlist.
  reachedPlaying = false;
  finishing = false;
  playing = false;
  currentTime = 0;
  duration = 0;
  if (loaded) {
    await channel.pause().catch(() => {});
    loaded = 0;
  }

  const load = ++loads;
  loaded = load;
  loadedPlayId = playId;
  if (!(await channel.load([{ url, title: "Preview" }], { repeat: AUDIO_REPEAT.OFF }))) {
    if (loaded === load) loaded = 0;
    return;
  }
  // The player can drop a lone play command right after a load.
  await channel.jumpTo(0);
  await channel.play();
};

/** Plays `source`; its statuses carry `playId` to name this play. */
export const playPreview = async (source: string | number, playId?: number): Promise<void> => {
  const request = ++latestRequest;
  try {
    const url = await resolveSourceUri(source);
    if (request !== latestRequest) return;
    await runCommand(() => loadPreview(url, request, playId));
  } catch (error) {
    if (request === latestRequest) {
      reachedPlaying = false;
      await runCommand(async () => {
        await channel.pause().catch(() => {});
        await teardown(true);
      });
    }
    log.w("Preview", `preview play failed: ${(error as Error)?.message}`);
    throw error;
  }
};

export const stopPreview = async (): Promise<void> => {
  latestRequest += 1;
  // Reject a late natural-end callback as soon as a user stop is requested.
  reachedPlaying = false;
  try {
    await runCommand(async () => {
      await channel.pause().catch(() => {});
      await teardown(true);
    });
  } catch {
    // Stopping a short preview is best-effort.
  }
};

export const addPreviewListener = (cb: (status: PreviewStatus) => void): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
