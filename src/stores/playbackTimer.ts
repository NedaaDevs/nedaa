import { create } from "zustand";

import { MINUTE_MS, TIMER_KIND, type TimerItem } from "@/constants/AudioPlayer";

// A length counts only while audio plays: `leftMs` as of `since`, held at null.
// A clock time is a moment, so it counts down either way.
export type PlaybackTimer =
  | { kind: typeof TIMER_KIND.MINUTES; minutes: number; leftMs: number; since: number | null }
  | { kind: typeof TIMER_KIND.ITEM_END }
  | { kind: typeof TIMER_KIND.CLOCK; at: number };

type PlaybackTimerState = {
  timer: PlaybackTimer | null;
  /** The player the timer was set on; its screens show a timer waiting. */
  owner: TimerItem | null;
  /** The shared player's audio plays or buffers: a length counts on. */
  playing: boolean;
  setMinutes: (minutes: number, owner: TimerItem, now?: number) => void;
  setItemEnd: (owner: TimerItem) => void;
  setClock: (at: number, owner: TimerItem) => void;
  cancel: () => void;
  setPlaying: (playing: boolean, now?: number) => void;
};

/** Milliseconds until the timer ends; null for none, or for the item's end. */
export const timerLeftMs = (timer: PlaybackTimer | null, now: number): number | null => {
  switch (timer?.kind) {
    case TIMER_KIND.MINUTES:
      return timer.since === null ? timer.leftMs : timer.leftMs - (now - timer.since);
    case TIMER_KIND.CLOCK:
      return timer.at - now;
    default:
      return null;
  }
};

/** The next moment the clock reads hour:minute: today, or else tomorrow. */
export const clockTarget = (hour: number, minute: number, now: number) => {
  const today = new Date(now);
  today.setHours(hour, minute, 0, 0);
  // A time the clocks skip in spring stops where the clock jumps to.
  if (today.getHours() !== hour || today.getMinutes() !== minute) today.setHours(hour + 1, 0, 0, 0);
  if (today.getTime() > now) return { at: today.getTime(), tomorrow: false };
  const next = new Date(today);
  next.setDate(today.getDate() + 1);
  return { at: next.getTime(), tomorrow: true };
};

export const usePlaybackTimerStore = create<PlaybackTimerState>()((set) => ({
  timer: null,
  owner: null,
  playing: false,
  setMinutes: (minutes, owner, now = Date.now()) =>
    set(({ playing }) => ({
      owner,
      timer: {
        kind: TIMER_KIND.MINUTES,
        minutes,
        leftMs: minutes * MINUTE_MS,
        since: playing ? now : null,
      },
    })),
  setItemEnd: (owner) => set({ owner, timer: { kind: TIMER_KIND.ITEM_END } }),
  setClock: (at, owner) => set({ owner, timer: { kind: TIMER_KIND.CLOCK, at } }),
  cancel: () => set({ timer: null, owner: null }),
  setPlaying: (playing, now = Date.now()) =>
    set((state) => {
      if (state.playing === playing) return state;
      const { timer } = state;
      if (timer?.kind !== TIMER_KIND.MINUTES) return { playing };
      // A pause banks what is left; a play counts on from now.
      const leftMs = timerLeftMs(timer, now) ?? timer.leftMs;
      return { playing, timer: { ...timer, leftMs, since: playing ? now : null } };
    }),
}));
