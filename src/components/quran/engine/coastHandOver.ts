/** The coast after a drag hands the column to a playing glide at this speed, in points a second. */
export const COAST_HAND_OVER_PT_S = 20;

/**
 * Whether a coast moving at `speed` (points a second, positive down the
 * column) hands over to a glide moving at `glide`; null while no glide plays,
 * so the coast runs out. Down the column it hands over at the glide's own
 * speed when that is faster, so the page never slows below it and speeds up.
 */
export const coastHandsOver = (speed: number, glide: number | null): boolean => {
  "worklet";
  if (glide === null) return false;
  const floor = speed > 0 ? Math.max(COAST_HAND_OVER_PT_S, glide) : COAST_HAND_OVER_PT_S;
  return Math.abs(speed) <= floor;
};

/** The most time reanimated's decay moves in one step, in milliseconds. */
export const COAST_STEP_MAX_MS = 64;

/**
 * The coast's speed over one frame, in points a second: `moved` points in
 * `ms`. A stalled frame counts as one capped step, as the decay moved.
 */
export const coastSpeed = (moved: number, ms: number): number => {
  "worklet";
  return (moved * 1000) / Math.min(ms, COAST_STEP_MAX_MS);
};
