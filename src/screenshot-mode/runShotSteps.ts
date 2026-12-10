import type { ScreenshotScreenKey } from "@/constants/Screenshot";
import { SHOT_STEP, type ShotStep, type ShotStepKind } from "@/screenshot-mode/shotSteps";

type Handler = (step: ShotStep) => void | Promise<void>;

/** The steps each screen can perform; a missing one fails the shot. */
export type ShotHandlers = Partial<
  Record<ScreenshotScreenKey, Partial<Record<Exclude<ShotStepKind, "wait">, Handler>>>
>;

type Run = Readonly<{
  id: string;
  screen: ScreenshotScreenKey;
  steps: readonly ShotStep[];
  handlers: ShotHandlers;
  sleep: (ms: number) => Promise<void>;
  // False once another shot has opened; the film then stops where it stands.
  current: () => boolean;
}>;

/**
 * Runs a shot's steps in order; checks them all against the screen first.
 * Resolves true when every step ran, false when another shot took over.
 */
export const runShotSteps = async ({
  id,
  screen,
  steps,
  handlers,
  sleep,
  current,
}: Run): Promise<boolean> => {
  const own = handlers[screen] ?? {};
  const missing = steps.find((step) => step.do !== SHOT_STEP.WAIT && own[step.do] === undefined);
  if (missing !== undefined) throw new Error(`shot ${id}: ${screen} cannot ${missing.do}`);
  for (const step of steps) {
    if (!current()) return false;
    if (step.do === SHOT_STEP.WAIT) await sleep(step.ms);
    else await own[step.do]?.(step);
  }
  return current();
};
