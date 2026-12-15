/** The Hide ayahs row while the bars hide: its drawn height, the least it
 *  shrinks to, and the room it keeps from the last line's ink. Points. */
export const HIDE_PILL = { HEIGHT: 36, MIN_HEIGHT: 28, GAP: 4 } as const;

/** Where the row sits: in the band under the ink, or in the bottom inset. */
export const HidePillZone = { BAND: "band", INSET: "inset" } as const;
export type HidePillZoneType = (typeof HidePillZone)[keyof typeof HidePillZone];

export type HidePillPlace = { zone: HidePillZoneType; top: number; drawn: number };

type Room = {
  // The lowest ink of the last line in view, marks included; null unmeasured.
  inkBottom: number | null;
  // Where the bottom inset starts, and its height to the screen's edge.
  insetTop: number;
  insetHeight: number;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The row at the foot of the band under the text, shrunk to fit it; in the
 *  inset when the band is under the least height. Touch grows down only. */
export const hidePillPlace = ({ inkBottom, insetTop, insetHeight }: Room): HidePillPlace => {
  const band = inkBottom === null ? -Infinity : insetTop - inkBottom;
  if (band >= HIDE_PILL.MIN_HEIGHT) {
    const drawn = clamp(band - HIDE_PILL.GAP, HIDE_PILL.MIN_HEIGHT, HIDE_PILL.HEIGHT);
    return { zone: HidePillZone.BAND, top: insetTop - drawn, drawn };
  }
  const drawn = HIDE_PILL.MIN_HEIGHT;
  const top = Math.min(insetTop, insetTop + insetHeight - drawn);
  return { zone: HidePillZone.INSET, top, drawn };
};
