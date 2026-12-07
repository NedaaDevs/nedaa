import type { AudioOwner } from "@/constants/AudioEngine";
import { TIMER_FADE, TIMER_KIND } from "@/constants/AudioPlayer";
import { TOAST_KIND } from "@/constants/Toast";
import i18n from "@/localization/i18n";
import { timerLeftMs, usePlaybackTimerStore } from "@/stores/playbackTimer";
import { useToastStore } from "@/stores/toast";
import { onForeground } from "@/utils/appForeground";
import { AppLogger } from "@/utils/appLogger";

// Ends the shared player's audio for the timer: the sound fades over the last
// seconds, then the audio pauses in place; at an item's end the player itself
// pauses there. Each wait is read from the clock.

const log = AppLogger.create("audio-timer");

/** What the timer needs of a player: a pause, the loudness for the fade, and
 *  a pause at the playing track's end. */
export type TimerHost = {
  pause: () => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  pauseAtItemEnd: (on: boolean) => Promise<void>;
};

const FULL = 1;

const hosts: Partial<Record<AudioOwner, TimerHost>> = {};
// The player whose audio sounds or last sounded; it gets the fade and pause.
let active: AudioOwner | null = null;
// What is left of the item while it is the last part before the item's end.
let item: { leftMs: number; since: number | null } | null = null;
// The loudness the player confirmed, and one asked of it and not yet confirmed.
let volume = FULL;
let asked: number | null = null;
let wake: ReturnType<typeof setTimeout> | null = null;
let finishing = false;
// The player asked to pause at its track's end.
let armed: AudioOwner | null = null;

const store = () => usePlaybackTimerStore.getState();

const setVolume = (next: number): Promise<void> => {
  const owner = active;
  if (!owner || next === (asked ?? volume)) return Promise.resolve();
  asked = next;
  const done = hosts[owner]?.setVolume(next) ?? Promise.resolve();
  return done
    .then(
      () => {
        volume = next;
      },
      (error: unknown) => log.w("Timer", `volume ${next} failed: ${String(error)}`)
    )
    .finally(() => {
      if (asked === next) asked = null;
    });
};

const askPauseAtEnd = (by: AudioOwner, on: boolean): void => {
  hosts[by]
    ?.pauseAtItemEnd(on)
    .catch((error: unknown) => log.w("Timer", `pause at the end ${on} failed: ${String(error)}`));
};

const arm = (owner: AudioOwner | null): void => {
  if (owner === armed) return;
  if (armed) askPauseAtEnd(armed, false);
  armed = owner;
  if (!owner) return;
  hosts[owner]?.pauseAtItemEnd(true).catch((error: unknown) => {
    log.w("Timer", `pause at the end failed: ${String(error)}`);
    // The player still owes the pause: the next check asks again.
    if (armed === owner) armed = null;
  });
};

// The item is over or gone, and with it the player's pause at its end.
const dropItem = (): void => {
  item = null;
  arm(null);
};

const itemLeftMs = (now: number): number | null =>
  item && (item.since === null ? item.leftMs : item.leftMs - (now - item.since));

const finish = async (by: AudioOwner | null, itemEnd = false): Promise<void> => {
  finishing = true;
  log.i("Timer", `pausing ${by ?? "nothing"}${itemEnd ? " at the item's end" : ""}`);
  const host = by ? hosts[by] : undefined;
  // Whatever follows the item stays silent while the pause lands.
  if (itemEnd) void setVolume(0);
  let paused = true;
  try {
    await host?.pause();
  } catch (error) {
    paused = false;
    log.w("Timer", `pause failed: ${String(error)}`);
  } finally {
    finishing = false;
  }
  // The time is up either way; only a real pause is announced.
  store().cancel();
  await setVolume(FULL);
  if (!paused) return;
  useToastStore
    .getState()
    .show({ kind: TOAST_KIND.INFO, message: i18n.t("audioPlayer.timer.done") });
};

const check = (): void => {
  if (wake) clearTimeout(wake);
  wake = null;
  if (finishing) return;
  const { timer, playing } = store();
  arm(timer?.kind === TIMER_KIND.ITEM_END && item ? active : null);
  const now = Date.now();
  if (!timer) {
    void setVolume(FULL);
    return;
  }
  // A clock time passes while the audio rests: nothing is left to pause.
  if (timer.kind === TIMER_KIND.CLOCK && !playing) {
    void setVolume(FULL);
    const left = timer.at - now;
    if (left <= 0) store().cancel();
    else wake = setTimeout(check, left);
    return;
  }
  const left = timer.kind === TIMER_KIND.ITEM_END ? itemLeftMs(now) : timerLeftMs(timer, now);
  if (!playing || !active || left === null) {
    void setVolume(FULL);
    return;
  }
  if (left <= 0) {
    // The player pauses at the item's end; silent until then.
    if (timer.kind === TIMER_KIND.ITEM_END) void setVolume(0);
    else void finish(active);
    return;
  }
  if (left > TIMER_FADE.MS) {
    void setVolume(FULL);
    wake = setTimeout(check, left - TIMER_FADE.MS);
    return;
  }
  void setVolume(left / TIMER_FADE.MS);
  wake = setTimeout(check, Math.min(TIMER_FADE.STEP_MS, left));
};

usePlaybackTimerStore.subscribe(check);
// The app's own timers may sleep in the background while the clock runs on.
onForeground(check);

export const playbackTimer = {
  /** Lets the timer pause this player and fade its sound. */
  attach: (owner: AudioOwner, host: TimerHost): void => {
    hosts[owner] = host;
  },
  /** The player's audio sounds, or buffers, or rests. */
  playing: (owner: AudioOwner, playing: boolean): void => {
    if (!playing && owner !== active) return;
    active = owner;
    const now = Date.now();
    // A clock time that passed while the audio rested is over before it counts.
    const { timer } = store();
    if (playing && timer?.kind === TIMER_KIND.CLOCK && timer.at <= now) store().cancel();
    if (item) item = { leftMs: itemLeftMs(now) ?? item.leftMs, since: playing ? now : null };
    store().setPlaying(playing, now);
    check();
  },
  /** Milliseconds of audio before the item ends, or null while more follows. */
  itemLeft: (owner: AudioOwner, ms: number | null): void => {
    if (owner !== active) return;
    item = ms === null ? null : { leftMs: ms, since: store().playing ? Date.now() : null };
    check();
  },
  /** The player moves to another track or queue; its time left comes with progress. */
  trackMoved: (owner: AudioOwner): void => {
    if (owner !== active) return;
    dropItem();
    check();
  },
  /** The item ended; true when the timer waited for it and pauses the audio. */
  itemEnded: (owner: AudioOwner): boolean => {
    dropItem();
    // The timer's own pause is landing; the item's end changes nothing.
    if (finishing) return true;
    if (store().timer?.kind !== TIMER_KIND.ITEM_END) return false;
    void finish(owner, true);
    return true;
  },
  /** The player's session ends; the timer waits for the next audio. */
  released: async (owner: AudioOwner): Promise<void> => {
    if (owner !== active) return;
    dropItem();
    await setVolume(FULL);
    active = null;
    store().setPlaying(false);
  },
};
