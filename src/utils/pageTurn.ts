/** The paper-coloured gap between two sheets as they slide, in points. */
export const PAGE_TURN_GAP = 14;

/** How much of a drag past the first or last page moves it. */
export const END_RESISTANCE = 0.25;

/**
 * Where a drag puts the pager. It reaches the neighbours of the unit it started
 * from and no further; past the mushaf's ends it only gives a little.
 */
export const draggedPosition = (at: number, target: number, total: number): number => {
  "worklet";
  const held = Math.min(target + 1, Math.max(target - 1, at));
  if (held < 1) return 1 - (1 - held) * END_RESISTANCE;
  if (held > total) return total + (held - total) * END_RESISTANCE;
  return held;
};
