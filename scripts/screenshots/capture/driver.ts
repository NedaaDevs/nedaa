import type { Target } from "../devices.ts";
import type { Locale, Theme } from "../locales.ts";
import type { ScreenshotScreenKey } from "@/constants/Screenshot";
import type { ShotStep } from "@/screenshot-mode/shotSteps";

/** One capture: the screen, how it looks, and the link that opens it. */
export type CaptureRequest = Readonly<{
  screen: ScreenshotScreenKey;
  locale: Locale;
  theme: Theme;
  seed: string;
  // The id the app echoes once this capture's screen is drawn.
  token: string;
  // The screenshot link the app opens, carrying the token as `shot`.
  url: string;
  // A film's name, and what the app does once the screen is ready.
  id?: string;
  steps: readonly ShotStep[];
}>;

/** A screen recording in progress. */
export type Recording = Readonly<{
  // Ends the recording and writes the film without its first headMs.
  stop: (cut: { headMs: number }) => Promise<void>;
}>;

/** The device setting a run of captures shares. */
export type CaptureLook = Readonly<{ locale: Locale; theme: Theme }>;

/**
 * Drives one platform's device through captures. A run calls `prepare` per
 * locale and theme; `open`, `waitUntilReady` and `screenshot` per capture;
 * and `restore` once as it exits, Ctrl-C included.
 */
export type CaptureDriver = Readonly<{
  prepare: (target: Target, look: CaptureLook) => Promise<void>;
  // Clears the last ready signal, then starts the app cold on the request.
  open: (target: Target, request: CaptureRequest) => Promise<void>;
  // Resolves once the app signals this request's token; throws on timeout.
  waitUntilReady: (target: Target, request: CaptureRequest, timeoutMs: number) => Promise<void>;
  screenshot: (target: Target, outPath: string) => Promise<void>;
  // Films only. Resolves once the app has run the steps; throws if one failed.
  waitUntilStepsDone?: (
    target: Target,
    request: CaptureRequest,
    timeoutMs: number
  ) => Promise<void>;
  // Films only. Starts a silent recording that becomes an H.264 mp4 at outPath.
  startRecording?: (target: Target, outPath: string) => Promise<Recording>;
  restore: (target: Target) => Promise<void>;
}>;
