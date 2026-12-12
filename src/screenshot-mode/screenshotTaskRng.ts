import { ALARM_SCREENSHOT_SCREENS, type ScreenshotScreenKey } from "@/constants/Screenshot";
import { seededRng, type Rng } from "@/utils/rng";

// The seed of the shot being opened, or null when its draw stays random.
let pinned: number | null = null;

/** Pins the task boards' draw for the shot being opened, if its preset asks. */
export const pinScreenshotDraw = (screen: ScreenshotScreenKey, payload: unknown): void => {
  const seed =
    ALARM_SCREENSHOT_SCREENS.has(screen) && typeof payload === "object" && payload !== null
      ? (payload as { drawSeed?: unknown }).drawSeed
      : undefined;
  pinned = typeof seed === "number" ? seed : null;
};

/** A fresh seeded draw when the open shot pins it, else null. */
export const screenshotTaskRng = (): Rng | null => (pinned === null ? null : seededRng(pinned));
