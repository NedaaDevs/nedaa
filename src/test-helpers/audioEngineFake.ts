import { Platform } from "react-native";

import {
  AUDIO_CAUSE,
  AUDIO_NORMAL_RATE,
  AUDIO_STATE,
  type AudioCause,
  type AudioCommand,
  type AudioOwner,
  type AudioRepeat,
  type AudioState,
} from "@/constants/AudioEngine";
import { PlatformType } from "@/enums/app";
import type {
  AudioChannel,
  AudioEngine,
  AudioEvents,
  AudioLoadOptions,
  AudioOutput,
  AudioTrack,
} from "@/services/audio/audioEngine";
import { atTrackEnd } from "@/services/audio/progressTick";

// The audio engine without the library, for service tests. It keeps the
// engine's rules; audioEngine.test.ts runs its contract over both.

type Command = "acquire" | "load" | "play" | "pause" | "jump" | "seek" | "clear";
type Queue = { owner: AudioOwner; tracks: AudioTrack[]; repeat: AudioRepeat; startAt?: number };

const events: Partial<Record<AudioOwner, AudioEvents>> = {};
const rates: Partial<Record<AudioOwner, number>> = {};
let owner: AudioOwner | null = null;
let queue: Queue | null = null;
// A queue is on the player from the start of its load until the next one.
let onPlayer = false;
let loads = 0;
let current = 0;
// As in the engine: the track a load or jump asked for, and the last reported.
let expected: number | null = null;
let sounding: number | null = null;
let armed = false;
let ended = false;
let reachedPlaying = false;
let peak = 0;
let peakDuration = 0;
let failed: number | null = null;
let pending = 0;
let replayedAlone = false;
// As the library: a one-shot pause at the playing track's end.
let pausingAtEnd = false;
const held = new Map<Command, Promise<void>>();
const failing = new Map<Command, Error>();
const commands: string[] = [];

// The point where the library would answer: a held or failing command waits
// or throws here.
const step = async (command: Command): Promise<void> => {
  pending += 1;
  try {
    const hold = held.get(command);
    held.delete(command);
    await (hold ?? Promise.resolve());
    const error = failing.get(command);
    failing.delete(command);
    if (error) throw error;
  } finally {
    pending -= 1;
  }
};

const ownerEvents = (): AudioEvents | undefined => (owner ? events[owner] : undefined);

const resetTrail = (position = 0) => {
  peak = position;
  peakDuration = position === 0 ? 0 : peakDuration;
};

const playedOut = (cause?: AudioCause): boolean => {
  if (cause === AUDIO_CAUSE.END) return true;
  return atTrackEnd(peak, peakDuration);
};

// Deleting a loaded queue shows as "clear", as the engine's delete does.
const dropQueue = (): void => {
  if (queue) commands.push("clear");
  queue = null;
  onPlayer = false;
  armed = false;
  ended = false;
  failed = null;
  expected = null;
  sounding = null;
  replayedAlone = false;
  pausingAtEnd = false;
};

// The owner's command: as in the engine, it lets a failed track replay again.
const owns = (by: AudioOwner): boolean => {
  if (owner !== by) return false;
  replayedAlone = false;
  return true;
};

const replay = async (by: AudioOwner): Promise<boolean> => {
  const index = failed;
  if (index === null || !queue) return true;
  const of = queue;
  failed = null;
  current = index;
  expected = index;
  resetTrail();
  commands.push(`jump:${index}`);
  try {
    await step("jump");
    // A replay moves the player, as a jump does.
    pausingAtEnd = false;
  } catch (error) {
    if (queue === of && failed === null) failed = index;
    throw error;
  }
  return owner === by;
};

const acquire = async (by: AudioOwner): Promise<void> => {
  if (owner !== by) loads += 1;
  await step("acquire");
  if (owner === by) return;
  const outgoing = owner;
  if (outgoing) {
    commands.push("pause");
    try {
      await events[outgoing]?.onEvict?.();
    } catch {
      // The engine logs a failed teardown and hands over.
    }
  }
  owner = by;
  rereadOutputs();
  dropQueue();
  for (const [other, handlers] of Object.entries(events)) {
    if (other !== by) handlers.onOtherAcquire?.();
  }
};

const load = async (
  by: AudioOwner,
  tracks: AudioTrack[],
  { startAt, repeat }: AudioLoadOptions
): Promise<boolean> => {
  if (!owns(by)) return false;
  const seq = ++loads;
  dropQueue();
  onPlayer = true;
  current = startAt ?? 0;
  expected = current;
  sounding = null;
  reachedPlaying = false;
  resetTrail();
  commands.push("load");
  await step("load");
  if (seq !== loads || owner !== by) return false;
  commands.push(`repeat:${repeat}`, `rate:${rates[by] ?? AUDIO_NORMAL_RATE}`);
  queue = { owner: by, tracks, repeat, startAt };
  return true;
};

const play = async (by: AudioOwner): Promise<void> => {
  if (!owns(by)) return;
  if (queue) armed = true;
  ended = false;
  if (!(await replay(by))) return;
  commands.push("play");
  await step("play");
};

const jumpTo = async (by: AudioOwner, index: number): Promise<void> => {
  if (!owns(by) || !queue) return;
  const before = failed;
  const from = current;
  const asked = expected;
  const of = queue;
  failed = null;
  armed = true;
  ended = false;
  current = index;
  expected = index;
  resetTrail();
  commands.push(`jump:${index}`);
  try {
    await step("jump");
    // A jump that fails never moves the player, so its pause at the end stays.
    pausingAtEnd = false;
  } catch (error) {
    if (queue === of && failed === null) failed = before;
    if (queue === of && current === index) current = from;
    if (queue === of && expected === index) expected = asked;
    throw error;
  }
};

const clear = async (by: AudioOwner): Promise<void> => {
  if (!owns(by)) return;
  loads += 1;
  commands.push("pause");
  dropQueue();
  await step("clear");
};

const resume = (): void => {
  const by = owner;
  if (!by) return;
  void (async () => {
    if (!(await replay(by))) return;
    commands.push("play");
    await step("play");
  })().catch(() => {});
};

const channel = (by: AudioOwner, handlers: AudioEvents): AudioChannel => {
  events[by] = handlers;
  return {
    acquire: () => acquire(by),
    release: () => {
      if (owner === by) owner = null;
    },
    owns: () => owner === by,
    load: (tracks, options) => load(by, tracks, options),
    play: () => play(by),
    pause: async () => {
      if (!owns(by)) return;
      commands.push("pause");
      await step("pause");
    },
    seek: async (position) => {
      if (!owns(by)) return;
      resetTrail(position);
      commands.push(`seek:${position}`);
      await step("seek");
    },
    jumpTo: (index) => jumpTo(by, index),
    setRepeat: async (repeat) => {
      if (!owns(by)) return;
      if (queue) queue = { ...queue, repeat };
      commands.push(`repeat:${repeat}`);
    },
    setRate: async (rate) => {
      rates[by] = rate;
      if (owns(by)) commands.push(`rate:${rate}`);
    },
    setVolume: async (volume) => {
      if (owns(by)) commands.push(`volume:${volume}`);
    },
    pauseAtTrackEnd: async (on) => {
      if (!owns(by)) return;
      pausingAtEnd = on;
      commands.push(`pauseAtEnd:${on}`);
    },
    clear: () => clear(by),
  };
};

// ---- Sound output ----

// What the system says, and what the engine last read or was told.
let routed: AudioOutput[] = [];
let known: AudioOutput[] | null = null;
let picks = 0;
const outputListeners = new Set<(outputs: AudioOutput[]) => void>();

const sameOutputs = (a: AudioOutput[], b: AudioOutput[]): boolean =>
  a.length === b.length &&
  a.every((o, i) => o.id === b[i].id && o.name === b[i].name && o.kind === b[i].kind);

const learnOutputs = (next: AudioOutput[]): void => {
  if (known && sameOutputs(known, next)) return;
  known = next;
  outputListeners.forEach((listener) => {
    try {
      listener(next);
    } catch {
      // The engine logs a failed listener and tells the rest.
    }
  });
};

const rereadOutputs = (): void => learnOutputs(routed);

const canPickOutput = (): boolean => Platform.OS === PlatformType.IOS;

export const audioEngine: AudioEngine = {
  channel,
  current: () => owner,
  outputs: () => (known ??= routed),
  onOutputs: (listener) => {
    known ??= routed;
    outputListeners.add(listener);
    return () => {
      outputListeners.delete(listener);
    };
  },
  canPickOutput,
  pickOutput: () => {
    if (canPickOutput()) picks += 1;
  },
};

/** Plays the library's side, and shows what the services asked of it. */
export const audioEngineFake = {
  /** load, play, pause, jump:<index>, seek:<s>, repeat:<mode>, rate:<x>,
   *  volume:<v>, pauseAtEnd:<on>, clear */
  commands,
  queue: (): Queue | null => queue,
  rate: (of: AudioOwner): number | undefined => rates[of],
  /** The player will pause at the playing track's end. */
  pausingAtEnd: (): boolean => pausingAtEnd,
  /** The latest queue's track `index` sounds. */
  track: (index: number, cause?: AudioCause): void => {
    if (!onPlayer) return;
    pausingAtEnd = false;
    if (failed !== null) {
      expected = null;
      return;
    }
    // As in the engine: a late report of the sounding track while a jump lands
    // is dropped; a skip to any other track came from outside.
    if (expected !== null && index !== expected && index === sounding) return;
    const moved = cause === AUDIO_CAUSE.SKIP || cause === AUDIO_CAUSE.USER;
    const outside = moved && index !== expected && index !== sounding;
    const reported = playedOut(cause) ? AUDIO_CAUSE.END : outside ? AUDIO_CAUSE.OUTSIDE : cause;
    if (outside && expected === sounding) expected = null;
    if (index === expected) expected = null;
    current = index;
    sounding = index;
    armed = true;
    ended = false;
    resetTrail();
    ownerEvents()?.onTrack?.(index, reported);
  },
  state: (state: AudioState, cause?: AudioCause): void => {
    if (!armed) return;
    if (failed !== null) {
      if (state === AUDIO_STATE.PLAYING && pending === 0) {
        if (replayedAlone) {
          commands.push("pause");
          return;
        }
        replayedAlone = true;
        resume();
      } else if (cause === AUDIO_CAUSE.ERROR) return;
      else if (state !== AUDIO_STATE.PAUSED && state !== AUDIO_STATE.STOPPED) return;
    } else if (cause === AUDIO_CAUSE.ERROR && queue) {
      failed = current;
      expected = null;
      commands.push("pause");
      void step("pause").catch(() => {});
    }
    if (state === AUDIO_STATE.PAUSED && cause === AUDIO_CAUSE.END) pausingAtEnd = false;
    if (state === AUDIO_STATE.STOPPED && cause === AUDIO_CAUSE.END) {
      if (ended) return;
      ended = true;
    }
    if (state === AUDIO_STATE.PLAYING) {
      if (expected === sounding) expected = null;
      reachedPlaying = true;
      ended = false;
      rereadOutputs();
    }
    ownerEvents()?.onState?.(state, cause);
  },
  progress: (position: number, duration: number, seeked = false): void => {
    if (!armed || failed !== null) return;
    if (reachedPlaying && (seeked || position >= peak)) {
      peak = position;
      peakDuration = duration;
    }
    const rate = (owner && rates[owner]) ?? AUDIO_NORMAL_RATE;
    ownerEvents()?.onProgress?.(position, duration, seeked, rate);
  },
  /** A button on the system's media card; a cleared queue's card only pauses. */
  press: (command: AudioCommand): void => {
    const handler = queue ? ownerEvents()?.onCommand : undefined;
    if (handler) handler(command);
    else commands.push("pause");
  },
  /** The next call of `command` waits until the returned release runs. */
  hold: (command: Command): (() => void) => {
    let release = () => {};
    held.set(command, new Promise<void>((resolve) => (release = resolve)));
    return () => release();
  },
  /** The next call of `command` rejects with `error`. */
  fail: (command: Command, error: Error): void => {
    failing.set(command, error);
  },
  /** The system reports where the sound plays. */
  route: (outputs: AudioOutput[]): void => {
    routed = outputs;
    learnOutputs(outputs);
  },
  /** The sound moves without a report, as before the library listened. */
  reroute: (outputs: AudioOutput[]): void => {
    routed = outputs;
  },
  /** How often the system's output picker opened. */
  picks: (): number => picks,
  /** Forgets the player's state; the services' channels stay. */
  reset: (): void => {
    routed = [];
    known = null;
    picks = 0;
    outputListeners.clear();
    owner = null;
    dropQueue();
    loads = 0;
    current = 0;
    expected = null;
    sounding = null;
    reachedPlaying = false;
    resetTrail();
    pending = 0;
    held.clear();
    failing.clear();
    commands.length = 0;
  },
};

/** Each command was sent, the last of each in this order. */
export const expectSentInOrder = (sent: readonly string[], ...expected: string[]): void => {
  for (const command of expected) expect(sent).toContain(command);
  const at = expected.map((command) => sent.lastIndexOf(command));
  expect(at).toEqual([...at].sort((a, b) => a - b));
};
