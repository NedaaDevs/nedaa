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
