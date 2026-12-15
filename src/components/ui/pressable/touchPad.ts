import { getTokenValue } from "tamagui";

// A touch must land inside every ancestor's frame: iOS tests each parent
// first (RCTViewComponentView betterHitTest). Keep each grown box inside.

/** Half the gap between a drawn box and the touch floor; none past it.
 *  Reads the token at call time, so call it in render, not at module load. */
export const touchGrowth = (drawn: number) =>
  Math.max(0, getTokenValue("$target", "size") - drawn) / 2;

/** Grows the box around one mark `drawn` points square, such as an icon.
 *  Keep the grown box inside its parent: give the parent that much room. */
export const touchPad = (drawn: number) => {
  const pad = touchGrowth(drawn);
  return { padding: pad, margin: pad === 0 ? 0 : -pad };
};

/** A fixed square box at least the floor wide, keeping the footprint of `side`.
 *  Its parent holds the grown box, as for `touchPad`. */
export const touchBox = (side: number) => {
  const pad = touchGrowth(side);
  const box = side + 2 * pad;
  return {
    width: box,
    height: box,
    margin: pad === 0 ? 0 : -pad,
    alignItems: "center",
    justifyContent: "center",
  } as const;
};

/** A box that holds the floor in layout, so its growth covers no neighbour. */
export const touchFloor = () => {
  const floor = getTokenValue("$target", "size");
  return { minHeight: floor, minWidth: floor };
};

/** Each box's width when `count` boxes tile a row `row` points wide: the floor
 *  when they fit, else an even share, never under $9. Unmeasured: the floor. */
export const touchShare = (row: number | null, count: number) => {
  const floor = getTokenValue("$target", "size");
  if (row === null) return floor;
  return Math.max(getTokenValue("$9", "size"), Math.min(floor, Math.floor(row / count)));
};
