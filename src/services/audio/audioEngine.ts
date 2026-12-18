import { AppState, PermissionsAndroid, Platform } from "react-native";
import {
  AudioDevices,
  AudioRoutePicker,
  PlayerQueue,
  TrackPlayer,
} from "react-native-nitro-player";
import type {
  Reason,
  TAudioOutputChangeReason,
  RepeatMode,
  TAudioOutput,
  TAudioOutputType,
  TrackItem,
  TrackPlayerState,
} from "react-native-nitro-player";

import {
  AUDIO_CARD_ICON,
  AUDIO_CAUSE,
  AUDIO_COMMAND,
  AUDIO_NORMAL_RATE,
  AUDIO_OUTPUT_KIND,
  AUDIO_REPEAT,
  AUDIO_STATE,
  type AudioCause,
  type AudioCommand,
  type AudioOutputKind,
  type AudioOwner,
  type AudioRepeat,
  type AudioState,
} from "@/constants/AudioEngine";
import { APP_STATE } from "@/constants/AppState";
import {
  AUDIO_LOG_OPERATION,
  AUDIO_PAUSE_REASON,
  type AudioPauseReason,
} from "@/constants/logEvents/audio";
import { LOG_EVENT } from "@/constants/LogEvents";
import {
  createAudioLog,
  logAudioOperationFailure,
  tryAudioLog,
} from "@/services/audio/audioLogging";
import { PlatformType } from "@/enums/app";
import i18n from "@/localization/i18n";
import { AppLogger } from "@/utils/appLogger";
import { atTrackEnd } from "@/services/audio/progressTick";

// The only module that talks to the audio library. Services take turns on its
// one player through channels; a library change stays inside this file.

const log = createAudioLog("audio-engine");

export type AudioTrack = {
  url: string;
  title: string;
  artist?: string;
  album?: string;
  artwork?: string;
  duration?: number;
};

export type AudioEvents = {
  onState?: (state: AudioState, cause?: AudioCause) => void;
  /** A new track sounds; END says the one before it played out. */
  onTrack?: (index: number, cause?: AudioCause) => void;
  /** `rate` is how fast the position moves on: seconds of audio a second. */
  onProgress?: (position: number, duration: number, seeked: boolean, rate: number) => void;
  /** Another service takes the player; it waits for this to finish. */
  onEvict?: () => void | Promise<void>;
  /** Another service took the player. */
  onOtherAcquire?: () => void;
  /** A button on the system's media card; without this handler it pauses. */
  onCommand?: (command: AudioCommand) => void;
};

export type AudioLoadOptions = { startAt?: number; repeat: AudioRepeat };

/** A service's handle; its commands do nothing while another owns the player */
export type AudioChannel = {
  acquire: () => Promise<void>;
  release: () => void;
  owns: () => boolean;
  /** Replaces the queue; false when a newer load or another owner came first. */
  load: (tracks: AudioTrack[], options: AudioLoadOptions) => Promise<boolean>;
  /** Plays; after an error, plays the failed track again. */
  play: () => Promise<void>;
  pause: () => Promise<void>;
  seek: (position: number) => Promise<void>;
  jumpTo: (index: number) => Promise<void>;
  setRepeat: (repeat: AudioRepeat) => Promise<void>;
  /** Kept for its queues; applied at once while this service owns the player. */
  setRate: (rate: number) => Promise<void>;
  /** The loudness, from 0 (silent) to 1 (full); it stays until set again. */
  setVolume: (volume: number) => Promise<void>;
  /** Pauses at the playing track's end instead of moving on, reported as a
   *  pause with cause END; once. Any track change clears it. */
  pauseAtTrackEnd: (on: boolean) => Promise<void>;
  /** Stops the player and forgets the queue. */
  clear: () => Promise<void>;
};

/** A device the sound plays through; the name is the one the system gives. */
export type AudioOutput = { id: string; name: string; kind: AudioOutputKind };

export type AudioEngine = {
  channel: (owner: AudioOwner, events: AudioEvents) => AudioChannel;
  current: () => AudioOwner | null;
  /** Where the sound plays: usually one device, more when mirrored.
   *  The same array until the outputs change. */
  outputs: () => AudioOutput[];
  /** Calls the listener when the outputs change; returns its removal. */
  onOutputs: (listener: (outputs: AudioOutput[]) => void) => () => void;
  /** The system has an output picker the app can open: iOS's AirPlay. */
  canPickOutput: () => boolean;
  pickOutput: () => void;
};

const CAUSE_OF: Record<Reason, AudioCause> = {
  end: AUDIO_CAUSE.END,
  error: AUDIO_CAUSE.ERROR,
  skip: AUDIO_CAUSE.SKIP,
  repeat: AUDIO_CAUSE.REPEAT,
  user_action: AUDIO_CAUSE.USER,
};

const STATE_OF: Record<TrackPlayerState, AudioState> = {
  playing: AUDIO_STATE.PLAYING,
  paused: AUDIO_STATE.PAUSED,
  buffering: AUDIO_STATE.BUFFERING,
  stopped: AUDIO_STATE.STOPPED,
};

const REPEAT_MODE: Record<AudioRepeat, RepeatMode> = {
  [AUDIO_REPEAT.OFF]: "off",
  [AUDIO_REPEAT.QUEUE]: "Playlist",
  [AUDIO_REPEAT.TRACK]: "track",
};

const events: Partial<Record<AudioOwner, AudioEvents>> = {};
const rates: Partial<Record<AudioOwner, number>> = {};
let owner: AudioOwner | null = null;
let started: Promise<void> | null = null;
let listening = false;

// The queue on the player. Track ids carry the queue's number, so a change
// reported for a replaced queue is recognised and dropped.
let playlistId: string | null = null;
let queue = 0;
// Bumped by every load, clear and handover: a load that sees a newer value
// lost the player and deletes its own playlist.
let loads = 0;
let current = 0;
// The track a load or jump asked for, until its change arrives, and the
// track the player last reported.
let expected: number | null = null;
let sounding: number | null = null;
// State and progress carry no queue, so they count only once this queue's
// track sounds, or its owner plays or jumps on it after the load resolves.
let armed = false;
// Set by the queue's end, which Android may report more than once.
let ended = false;
let reachedPlaying = false;
// The furthest position on the sounding track, to tell a played-out track.
let peak = 0;
let peakDuration = 0;
// The track that failed; set until a play, a jump or a load.
let failed: number | null = null;
// Library calls the engine is waiting on. A PLAYING while none is pending
// came from outside the app: the lock screen, a headset, the notification.
let pending = 0;
// Set by a replay from outside; until the owner's next command, a play from
// outside a failed track leaves it paused, so a bad track cannot loop.
let replayedAlone = false;

const OUTPUT_DISCONNECTED = "device_disconnected" satisfies TAudioOutputChangeReason;
const PAUSE_ROUTE_WINDOW_MS = 500;
let observedState: AudioState | null = null;
let disconnectedAt: number | null = null;
let pauseRequests = 0;

const ownerEvents = (): AudioEvents | undefined => (owner ? events[owner] : undefined);

const idOf = (index: number) => `${queue}:${index}`;

const indexOf = (id: string): number | null => {
  const [of, index] = id.split(":").map(Number);
  return of === queue && Number.isInteger(index) ? index : null;
};

const resetTrail = (position = 0) => {
  peak = position;
  peakDuration = position === 0 ? 0 : peakDuration;
};

// A track played out when the library says "end", or when the change came
// within a tick or so of its end: iOS may report that as a skip.
const playedOut = (reason?: Reason): boolean => {
  if (reason === "end") return true;
  return atTrackEnd(peak, peakDuration);
};

const waitFor = async <T>(call: () => Promise<T>): Promise<T> => {
  pending += 1;
  try {
    return await call();
  } finally {
    pending -= 1;
  }
};

const requestPause = (): Promise<void> => {
  const by = owner;
  const track = current + 1;
  const failedPause = (error: unknown): void => {
    pauseRequests -= 1;
    if (by)
      tryAudioLog(() => AppLogger.event(LOG_EVENT.AUDIO_PAUSE_FAILED, { owner: by, track }, error));
  };
  pauseRequests += 1;
  try {
    const paused = TrackPlayer.pause();
    void paused.then(() => {
      pauseRequests -= 1;
    }, failedPause);
    return paused;
  } catch (error) {
    failedPause(error);
    throw error;
  }
};

const logPlaybackState = (state: AudioState, cause?: AudioCause): void => {
  const previous = observedState;
  observedState = state;
  if (!owner) return;
  const by = owner;
  if (state !== AUDIO_STATE.PAUSED && cause !== AUDIO_CAUSE.ERROR) return;
  if ((previous === AUDIO_STATE.PAUSED || failed !== null) && cause !== AUDIO_CAUSE.ERROR) return;
  const route = disconnectedAt !== null && Date.now() - disconnectedAt <= PAUSE_ROUTE_WINDOW_MS;
  disconnectedAt = null;
  let reason: AudioPauseReason = AUDIO_PAUSE_REASON.UNKNOWN;
  if (cause === AUDIO_CAUSE.ERROR) reason = AUDIO_PAUSE_REASON.ERROR;
  else if (cause === AUDIO_CAUSE.END) reason = AUDIO_PAUSE_REASON.END;
  else if (route && pauseRequests === 0) reason = AUDIO_PAUSE_REASON.ROUTE_CHANGE;
  else if (cause === AUDIO_CAUSE.USER || pauseRequests > 0) reason = AUDIO_PAUSE_REASON.USER;
  else if (!cause && (previous === AUDIO_STATE.PLAYING || previous === AUDIO_STATE.BUFFERING))
    reason = AUDIO_PAUSE_REASON.INTERRUPTION;
  tryAudioLog(() =>
    AppLogger.event(LOG_EVENT.AUDIO_PAUSED, {
      owner: by,
      track: current + 1,
      reason,
      inferred:
        reason === AUDIO_PAUSE_REASON.ROUTE_CHANGE ||
        reason === AUDIO_PAUSE_REASON.INTERRUPTION ||
        (reason === AUDIO_PAUSE_REASON.USER && cause !== AUDIO_CAUSE.USER),
    })
  );
};

// ── Outside moves and the system's media card ──

// A skip to a track that is neither the one the app asked for nor the one
// sounding came from the lock screen, a headset or the card.
const movedFromOutside = (index: number, reason?: Reason): boolean => {
  const cause = reason && CAUSE_OF[reason];
  const moved = cause === AUDIO_CAUSE.SKIP || cause === AUDIO_CAUSE.USER;
  return moved && index !== expected && index !== sounding;
};

// A late report of the sounding track while a jump lands would undo the jump.
const isLateReport = (index: number): boolean =>
  expected !== null && index !== expected && index === sounding;

const commandOf = (buttonId: string): AudioCommand | undefined =>
  Object.values(AUDIO_COMMAND).find((command) => command === buttonId);

// Android draws Stop on the card; iOS offers no such button on the lock screen.
const cardButtons = () => ({
  android: [{ id: AUDIO_COMMAND.STOP, title: i18n.t("common.stop"), icon: AUDIO_CARD_ICON.STOP }],
});

// A press for the owner's queue is its command; any other only pauses, so a
// card left from a cleared queue cannot keep sounding.
const onCardButton = (buttonId: string, track: TrackItem): void => {
  const command = commandOf(buttonId);
  if (!command) return;
  const handler = indexOf(track.id) !== null ? ownerEvents()?.onCommand : undefined;
  log.i("Player", `card ${command} for ${owner ?? "no one"}${handler ? "" : "; paused"}`);
  if (handler) handler(command);
  else void waitFor(requestPause).catch(() => {});
};

// iOS keeps the last track on the lock screen after a queue is deleted; the
// engine hides the card on a clear and shows it again at the next load.
// The wanted state is applied on one chain, so a show and a hide in quick
// succession land in order; a call that failed is tried again by the next.
let cardShown = true;
let cardWanted = true;
let cardChain: Promise<void> = Promise.resolve();
const applyCard = (): Promise<void> => {
  cardChain = cardChain.then(async () => {
    if (Platform.OS !== PlatformType.IOS || cardShown === cardWanted) return;
    const shown = cardWanted;
    try {
      await TrackPlayer.configure({ showInNotification: shown });
      cardShown = shown;
    } catch (error) {
      logAudioOperationFailure(AUDIO_LOG_OPERATION.CARD, error);
    }
  });
  return cardChain;
};
const showCard = (): Promise<void> => {
  cardWanted = true;
  return applyCard();
};
const hideCard = (): Promise<void> => {
  cardWanted = false;
  return applyCard();
};

const onChangeTrack = (track: TrackItem, reason?: Reason): void => {
  const index = indexOf(track.id);
  if (index === null) return;
  if (failed !== null) {
    expected = null;
    return;
  }
  if (isLateReport(index)) {
    log.d("Track", `${owner} late report of track ${index} while ${expected} lands; dropped`);
    return;
  }
  const cause = playedOut(reason)
    ? AUDIO_CAUSE.END
    : movedFromOutside(index, reason)
      ? AUDIO_CAUSE.OUTSIDE
      : reason && CAUSE_OF[reason];
  log.d(
    "Track",
    `${owner} track ${index} ${reason ?? "?"} → ${cause ?? "?"} peak=${peak}/${peakDuration}`
  );
  // A jump onto the track left behind never reports its own change.
  if (cause === AUDIO_CAUSE.OUTSIDE && expected === sounding) expected = null;
  if (index === expected) expected = null;
  current = index;
  sounding = index;
  armed = true;
  ended = false;
  resetTrail();
  ownerEvents()?.onTrack?.(index, cause);
};

// Plays the track that failed. If the call throws, the track stays failed,
// unless the queue changed meanwhile.
const replay = async (by: AudioOwner): Promise<boolean> => {
  const index = failed;
  const pid = playlistId;
  if (index === null || !pid) return true;
  const of = queue;
  failed = null;
  current = index;
  expected = index;
  resetTrail();
  try {
    await waitFor(() => TrackPlayer.playSong(idOf(index), pid));
  } catch (error) {
    if (queue === of && failed === null) failed = index;
    throw error;
  }
  return owner === by;
};

// The library may move to the next track after an error; the engine pauses
// it there, and the next play goes back to the track that failed.
const halt = (): void => {
  failed = current;
  expected = null;
  const by = owner;
  if (by)
    tryAudioLog(() =>
      AppLogger.event(LOG_EVENT.AUDIO_TRACK_FAILED, { owner: by, track: current + 1 })
    );
  void waitFor(requestPause).catch(() => {});
};

// A play from outside the app after an error resumes the track that failed.
const resume = (): void => {
  const by = owner;
  if (!by) return;
  log.i("Player", `${by} resumed from outside; replaying track ${failed}`);
  void (async () => {
    if (await replay(by)) await waitFor(() => TrackPlayer.play());
  })().catch((error) => logAudioOperationFailure(AUDIO_LOG_OPERATION.RESUME, error));
};

const onPlaybackStateChange = (nitroState: TrackPlayerState, reason?: Reason): void => {
  if (!armed) return;
  const state = STATE_OF[nitroState];
  const cause = reason && CAUSE_OF[reason];
  if (failed !== null) {
    if (state === AUDIO_STATE.PLAYING && pending === 0) {
      if (replayedAlone) {
        void waitFor(requestPause).catch(() => {});
        return;
      }
      replayedAlone = true;
      resume();
    } else if (cause === AUDIO_CAUSE.ERROR) return;
    else if (state !== AUDIO_STATE.PAUSED && state !== AUDIO_STATE.STOPPED) return;
  } else if (cause === AUDIO_CAUSE.ERROR && reason && playlistId) {
    logPlaybackState(state, cause);
    halt();
  }
  if (state === AUDIO_STATE.STOPPED && cause === AUDIO_CAUSE.END) {
    if (ended) return;
    ended = true;
  }
  if (state === AUDIO_STATE.PLAYING) {
    // A jump onto the sounding track reports no change: playing ends the wait.
    if (expected === sounding) expected = null;
    reachedPlaying = true;
    ended = false;
    rereadOutputs();
  }
  if (cause !== AUDIO_CAUSE.ERROR) logPlaybackState(state, cause);
  ownerEvents()?.onState?.(state, cause);
};

const onProgress = (position: number, duration: number, seeked?: boolean): void => {
  if (!armed || failed !== null) return;
  if (reachedPlaying && (seeked || position >= peak)) {
    peak = position;
    peakDuration = duration;
  }
  const rate = (owner && rates[owner]) ?? AUDIO_NORMAL_RATE;
  ownerEvents()?.onProgress?.(position, duration, seeked ?? false, rate);
};

// Deletes the playlists an earlier launch saved, which the library restores.
const sweep = async (): Promise<void> => {
  const saved = PlayerQueue.getAllPlaylists();
  for (const playlist of saved) await PlayerQueue.deletePlaylist(playlist.id).catch(() => {});
  if (saved.length > 0) log.i("Session", `deleted ${saved.length} saved playlists`);
};

// Runs on the first acquire, so opening the app never interrupts other audio.
const start = (): Promise<void> => {
  started ??= (async () => {
    if (!listening) {
      TrackPlayer.onChangeTrack(onChangeTrack);
      TrackPlayer.onPlaybackStateChange(onPlaybackStateChange);
      TrackPlayer.onPlaybackProgressChange(onProgress);
      TrackPlayer.onNotificationButtonPress(onCardButton);
      i18n.on("languageChanged", () => {
        void TrackPlayer.configure({ notificationButtons: cardButtons() }).catch(() => {});
      });
      tryAudioLog(() => {
        AppState.addEventListener("change", (next) => {
          const by = owner;
          const track = (sounding ?? current) + 1;
          const state = observedState;
          if (next === APP_STATE.BACKGROUND && armed && by && state) {
            tryAudioLog(() =>
              AppLogger.event(LOG_EVENT.AUDIO_BACKGROUNDED, {
                owner: by,
                track,
                state,
              })
            );
          }
        });
      });
      listening = true;
    }
    log.i("Session", "configuring audio session (first activation)");
    await sweep();
    await TrackPlayer.configure({
      showInNotification: true,
      androidAutoEnabled: false,
      carPlayEnabled: false,
      androidShowRemoteSkipButtons: false,
      notificationButtons: cardButtons(),
    });
    if (Platform.OS === PlatformType.ANDROID && Platform.Version >= 33) {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(
        () => {}
      );
    }
  })().catch((error) => {
    started = null;
    throw error;
  });
  return started;
};

// Forgets the queue at once, so its late events are dropped, then deletes it.
const dropQueue = (): Promise<void> => {
  const id = playlistId;
  playlistId = null;
  queue += 1;
  armed = false;
  observedState = null;
  disconnectedAt = null;
  ended = false;
  failed = null;
  expected = null;
  sounding = null;
  replayedAlone = false;
  return id ? PlayerQueue.deletePlaylist(id).catch(() => {}) : Promise.resolve();
};

// An owner's command lets the engine replay a failed track by itself again.
const allowed = (by: AudioOwner, command: string): boolean => {
  if (owner === by) {
    replayedAlone = false;
    return true;
  }
  log.d("Session", `${by} ${command} ignored: ${owner ?? "no one"} owns the player`);
  return false;
};

const acquire = async (by: AudioOwner): Promise<void> => {
  if (owner !== by) loads += 1;
  await start();
  if (owner === by) return;
  const outgoing = owner;
  if (outgoing) {
    log.i("Session", `evicting ${outgoing} for ${by}`);
    // Paused first, so its audio stops even if its teardown is slow or fails.
    await requestPause().catch(() => {});
    try {
      await events[outgoing]?.onEvict?.();
    } catch (error) {
      logAudioOperationFailure(AUDIO_LOG_OPERATION.EVICT, error);
    }
  }
  owner = by;
  rereadOutputs();
  await dropQueue();
  for (const [other, handlers] of Object.entries(events)) {
    if (other !== by) handlers.onOtherAcquire?.();
  }
};

const toItem = (track: AudioTrack, id: string): TrackItem => ({
  id,
  title: track.title,
  artist: track.artist ?? "",
  album: track.album ?? "",
  duration: track.duration ?? 0,
  url: track.url,
  artwork: track.artwork,
});

const load = async (
  by: AudioOwner,
  tracks: AudioTrack[],
  { startAt, repeat }: AudioLoadOptions
): Promise<boolean> => {
  if (!allowed(by, "load")) return false;
  const seq = ++loads;
  const dropped = dropQueue();
  const items = tracks.map((track, i) => toItem(track, idOf(i)));
  current = startAt ?? 0;
  expected = current;
  sounding = null;
  reachedPlaying = false;
  resetTrail();
  await dropped;
  const pid = await PlayerQueue.createPlaylist(by);
  const superseded = async (): Promise<boolean> => {
    if (seq === loads && owner === by) return false;
    await PlayerQueue.deletePlaylist(pid).catch(() => {});
    return true;
  };
  // Each step checks the load still holds the player before the next one.
  const steps = [
    () => PlayerQueue.addTracksToPlaylist(pid, items),
    () =>
      startAt === undefined
        ? PlayerQueue.loadPlaylist(pid)
        : PlayerQueue.loadPlaylist(pid, startAt),
    () => TrackPlayer.setRepeatMode(REPEAT_MODE[repeat]),
    () => TrackPlayer.setPlaybackSpeed(rates[by] ?? AUDIO_NORMAL_RATE),
  ];
  try {
    for (const step of steps) {
      await step();
      if (await superseded()) return false;
    }
  } catch (error) {
    await PlayerQueue.deletePlaylist(pid).catch(() => {});
    throw error;
  }
  // The library's show republishes its cached track, so it waits for the new queue.
  await showCard();
  playlistId = pid;
  return true;
};

const play = async (by: AudioOwner): Promise<void> => {
  if (!allowed(by, "play")) return;
  if (playlistId) armed = true;
  ended = false;
  if (!(await replay(by))) return;
  await waitFor(() => TrackPlayer.play());
};

const jumpTo = async (by: AudioOwner, index: number): Promise<void> => {
  const pid = playlistId;
  if (!allowed(by, `jumpTo ${index}`) || !pid) return;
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
  try {
    await waitFor(() => TrackPlayer.playSong(idOf(index), pid));
  } catch (error) {
    if (queue === of && failed === null) failed = before;
    if (queue === of && current === index) current = from;
    if (queue === of && expected === index) expected = asked;
    throw error;
  }
};

const seek = async (by: AudioOwner, position: number): Promise<void> => {
  if (!allowed(by, `seek ${position}`)) return;
  resetTrail(position);
  await TrackPlayer.seek(position);
};

const setRate = async (by: AudioOwner, rate: number): Promise<void> => {
  rates[by] = rate;
  if (allowed(by, `setRate ${rate}`)) await TrackPlayer.setPlaybackSpeed(rate);
};

// Deleting a playlist leaves its track sounding, so the player stops first.
const clear = async (by: AudioOwner): Promise<void> => {
  if (!allowed(by, "clear")) return;
  loads += 1;
  const paused = waitFor(requestPause).catch(() => {});
  await Promise.all([paused, dropQueue(), hideCard()]);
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
      if (allowed(by, "pause")) await waitFor(requestPause);
    },
    seek: (position) => seek(by, position),
    jumpTo: (index) => jumpTo(by, index),
    setRepeat: async (repeat) => {
      if (allowed(by, `setRepeat ${repeat}`)) await TrackPlayer.setRepeatMode(REPEAT_MODE[repeat]);
    },
    setRate: (rate) => setRate(by, rate),
    setVolume: async (volume) => {
      // The library takes a percent.
      if (allowed(by, `setVolume ${volume}`)) await TrackPlayer.setVolume(volume * 100);
    },
    pauseAtTrackEnd: async (on) => {
      if (allowed(by, `pauseAtTrackEnd ${on}`)) TrackPlayer.setPauseAtEndOfCurrentTrack(on);
    },
    clear: () => clear(by),
  };
};

// ---- Sound output ----

const OUTPUT_KIND: Record<TAudioOutputType, AudioOutputKind> = {
  built_in_speaker: AUDIO_OUTPUT_KIND.DEVICE,
  built_in_earpiece: AUDIO_OUTPUT_KIND.DEVICE,
  wired_headphones: AUDIO_OUTPUT_KIND.HEADPHONES,
  usb: AUDIO_OUTPUT_KIND.HEADPHONES,
  bluetooth: AUDIO_OUTPUT_KIND.BLUETOOTH,
  airplay: AUDIO_OUTPUT_KIND.AIRPLAY,
  car_audio: AUDIO_OUTPUT_KIND.CAR,
  hdmi: AUDIO_OUTPUT_KIND.SCREEN,
  line_out: AUDIO_OUTPUT_KIND.OTHER,
  unknown: AUDIO_OUTPUT_KIND.OTHER,
};

const outputListeners = new Set<(outputs: AudioOutput[]) => void>();
let outputsHeard = false;
// The outputs last read or reported; the same array until they change.
let known: AudioOutput[] | null = null;

const toOutputs = (reported: TAudioOutput[]): AudioOutput[] =>
  reported.map(({ id, name, type }) => ({
    id,
    name,
    kind: OUTPUT_KIND[type] ?? AUDIO_OUTPUT_KIND.OTHER,
  }));

const sameOutputs = (a: AudioOutput[], b: AudioOutput[]): boolean =>
  a.length === b.length &&
  a.every((o, i) => o.id === b[i].id && o.name === b[i].name && o.kind === b[i].kind);

// Keeps the outputs and tells the listeners, only when they differ.
const learnOutputs = (next: AudioOutput[]): void => {
  if (known && sameOutputs(known, next)) return;
  known = next;
  outputListeners.forEach((listener) => {
    try {
      listener(next);
    } catch (error) {
      logAudioOperationFailure(AUDIO_LOG_OPERATION.OUTPUT_LISTENER, error);
    }
  });
};

const readOutputs = (): AudioOutput[] | null => {
  try {
    return toOutputs(AudioDevices.getCurrentOutputs());
  } catch (error) {
    logAudioOperationFailure(AUDIO_LOG_OPERATION.OUTPUT_READ, error);
    return null;
  }
};

// The library cannot remove a listener, so the engine registers one, once;
// a failed try leaves the next read to try again.
const hearOutputs = (): void => {
  if (outputsHeard) return;
  try {
    AudioDevices.onOutputsChange((reported, reason) => {
      if (owner && reason === OUTPUT_DISCONNECTED) disconnectedAt = Date.now();
      learnOutputs(toOutputs(reported));
    });
    outputsHeard = true;
  } catch (error) {
    logAudioOperationFailure(AUDIO_LOG_OPERATION.OUTPUT_SUBSCRIBE, error);
  }
};

const outputs = (): AudioOutput[] => {
  hearOutputs();
  known ??= readOutputs() ?? [];
  return known;
};

// The library reports only changes; a route set before it listened shows
// when the app takes the player or plays.
const rereadOutputs = (): void => {
  hearOutputs();
  const read = readOutputs();
  if (read) learnOutputs(read);
};

// A listener hears changes from the outputs as they are when it starts.
const onOutputs = (listener: (outputs: AudioOutput[]) => void): (() => void) => {
  outputs();
  outputListeners.add(listener);
  return () => {
    outputListeners.delete(listener);
  };
};

const canPickOutput = (): boolean => Platform.OS === PlatformType.IOS && AudioRoutePicker !== null;

const pickOutput = (): void => {
  if (canPickOutput()) AudioRoutePicker?.showRoutePicker();
};

export const audioEngine: AudioEngine = {
  channel,
  current: () => owner,
  outputs,
  onOutputs,
  canPickOutput,
  pickOutput,
};
