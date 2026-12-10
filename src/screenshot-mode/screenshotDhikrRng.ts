import { ALARM_SCREENSHOT_SCREENS, type ScreenshotScreenKey } from "@/constants/Screenshot";
import { seededRng, type Rng } from "@/utils/rng";

// The seed of the shot being opened, or null when its draw stays random.
let pinned: number | null = null;

/** Pins the dhikr draw for the shot the router opens, when its preset asks. */
export const pinScreenshotDhikr = (screen: ScreenshotScreenKey, payload: unknown): void => {
  const seed =
    ALARM_SCREENSHOT_SCREENS.has(screen) && typeof payload === "object" && payload !== null
      ? (payload as { dhikrSeed?: unknown }).dhikrSeed
      : undefined;
  pinned = typeof seed === "number" ? seed : null;
};

/** A fresh seeded draw when the open shot pins the dhikr, else null. */
export const screenshotDhikrRng = (): Rng | null => (pinned === null ? null : seededRng(pinned));
