import { randomUUID } from "node:crypto";
import {
  SCREENSHOT_SCREENS,
  type ScreenshotScreenKey,
  type ScreenshotScenario,
} from "@/constants/Screenshot";
import { encodeShotSteps, type ShotStep } from "@/screenshot-mode/shotSteps";
import { seedFor, type ScreenKey } from "../screenshot-plan.ts";
import type { CaptureLook, CaptureRequest } from "./driver.ts";

// The scheme every build answers; the app also accepts nedaa:.
const SCHEME = "myapp";

type Opening = CaptureLook & {
  screen: ScreenshotScreenKey;
  seed: string;
  id?: string;
  steps: readonly ShotStep[];
  scenario?: ScreenshotScenario;
};

// The link for one capture, with a fresh token the app's ready signal echoes.
const request = ({ id, steps, scenario, ...open }: Opening): CaptureRequest => {
  const token = randomUUID();
  const query = new URLSearchParams({
    locale: open.locale,
    seed: open.seed,
    theme: open.theme,
    shot: token,
  });
  if (id !== undefined) query.set("id", id);
  if (steps.length > 0) query.set("steps", encodeShotSteps(steps));
  if (scenario !== undefined) query.set("scenario", scenario);
  return { ...open, id, steps, token, url: `${SCHEME}://screenshot/${open.screen}?${query}` };
};

// A plan screen drawn as text has no screen in the app to open.
const isAppScreen = (screen: string): screen is ScreenshotScreenKey =>
  (SCREENSHOT_SCREENS as readonly string[]).includes(screen);

/** A plan screen's request, on the seed the plan gives it. */
export const captureRequest = (job: CaptureLook & { screen: ScreenKey }): CaptureRequest => {
  const { screen } = job;
  if (!isAppScreen(screen)) throw new Error(`${screen} has no screen in the app to open`);
  return request({ ...job, screen, seed: seedFor(screen), steps: [] });
};

/** A shot's request: its own seed and scenario, and its steps when it is a film. */
export const shotRequest = (
  shot: {
    id: string;
    screen: ScreenshotScreenKey;
    seed: string;
    steps: readonly ShotStep[];
    scenario?: ScreenshotScenario;
  },
  look: CaptureLook
): CaptureRequest => request({ ...shot, ...look });

/** A screen opened on a scenario's day, city and clock. */
export const scenarioRequest = (
  open: { screen: ScreenshotScreenKey; seed: string; scenario: ScreenshotScenario },
  look: CaptureLook
): CaptureRequest => request({ ...open, ...look, steps: [] });
