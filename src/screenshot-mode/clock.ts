import { useSyncExternalStore } from "react";

import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";

/** The one moment every shot shows: 10:46 on 13 May 2026, UTC+3. */
export const SCREENSHOT_NOW_MS = Date.parse("2026-05-13T10:46:00+03:00");

// One object, so the hook's snapshot stays equal between ticks.
let pinned = new Date(SCREENSHOT_NOW_MS);
const TICK_MS = 1000;

// The film clock's moment, or null while the clock is pinned.
let running: Date | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** The pinned moment in a screenshot build, or later once a film runs it. */
export const screenshotNow = (): Date | null => (IS_SCREENSHOT_MODE ? (running ?? pinned) : null);

/** Pins the clock at a shot's moment, until a film runs it. */
export const pinScreenshotMoment = (ms: number): void => {
  if (pinned.getTime() === ms) return;
  pinned = new Date(ms);
  emit();
};

/** Starts a film's clock: it advances from the pinned moment each second. */
export const runScreenshotClock = (): void => {
  if (!IS_SCREENSHOT_MODE || timer !== null) return;
  const startedAt = Date.now();
  const from = pinned.getTime();
  timer = setInterval(() => {
    running = new Date(from + Date.now() - startedAt);
    emit();
  }, TICK_MS);
};

/** Stops the clock and pins it again, ready for the next shot. */
export const stopScreenshotClock = (): void => {
  if (timer !== null) clearInterval(timer);
  timer = null;
  running = null;
  emit();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The screenshot clock, redrawing its reader on each tick of a film. */
export const useScreenshotNow = (): Date | null =>
  useSyncExternalStore(subscribe, screenshotNow, screenshotNow);
