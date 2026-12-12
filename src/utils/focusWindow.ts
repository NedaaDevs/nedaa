import { PRAYER_FOCUS } from "@/constants/Countdown";

/** Whether a time that came in at `startedAt` is still in its focus window. */
export const inFocusWindow = (startedAt: number, now: number) =>
  now >= startedAt && now - startedAt < PRAYER_FOCUS.activeMs;
