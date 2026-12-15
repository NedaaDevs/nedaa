/** The Hide ayahs pill: drawn height, least height, gap above it, and the
 *  home indicator's bar with the space under it. Points. */
export const HIDE_PILL = { HEIGHT: 36, MIN_HEIGHT: 28, GAP: 4, INDICATOR: 13 } as const;

/** Where the row sits: in the band under the ink, in the bottom inset, or in
 *  the strip kept free under a page that scrolls. */
export const HidePillZone = { BAND: "band", INSET: "inset", STRIP: "strip" } as const;
export type HidePillZoneType = (typeof HidePillZone)[keyof typeof HidePillZone];

export type HidePillPlace = {
  zone: HidePillZoneType;
  top: number;
  drawn: number;
  touchTop: number;
  touchHeight: number;
};

type Room = {
  // The lowest ink of the last line in view, marks included; null unmeasured.
  inkBottom: number | null;
  // Where the bottom inset starts, and its height to the screen's edge.
  insetTop: number;
  insetHeight: number;
  // Room kept clear at the screen's foot for the home indicator.
  foot: number;
  // A page in view scrolls, so its text runs above the strip kept for the row.
  scrolls: boolean;
};

/** Room kept clear under the row: the home indicator, or the edge's margin. */
export const hidePillFoot = (insetBottom: number, edge: number) =>
  Math.max(edge, Math.min(insetBottom, HIDE_PILL.INDICATOR));

/** The paper kept under a scrolling page while Hide ayahs is on. */
export const hideStripHeight = (foot: number) => foot + HIDE_PILL.HEIGHT + HIDE_PILL.GAP;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

// The touch box grows down to the screen's edge, then up over clear paper.
const withTouch = (
  zone: HidePillZoneType,
  top: number,
  drawn: number,
  frame: number,
  clear: number,
  target: number
): HidePillPlace => {
  const height = Math.max(target, drawn);
  const over = Math.max(0, top + height - frame);
  const touchTop = top - Math.min(over, Math.max(0, clear));
  return { zone, top, drawn, touchTop, touchHeight: Math.min(height, frame - touchTop) };
};

/** The row under the text, shrunk to its band, else above the indicator or in
 *  a scrolling page's strip. Null while it would cover text it cannot see. */
export const hidePillPlace = (room: Room, target: number): HidePillPlace | null => {
  const { inkBottom, insetTop, insetHeight, foot, scrolls } = room;
  const frame = insetTop + insetHeight;
  const rest = frame - foot;
  if (rest - HIDE_PILL.MIN_HEIGHT < 0) return null;
  if (scrolls) {
    const drawn = Math.min(HIDE_PILL.HEIGHT, rest);
    return withTouch(HidePillZone.STRIP, rest - drawn, drawn, frame, 0, target);
  }
  const band = inkBottom === null ? -Infinity : insetTop - inkBottom;
  if (band >= HIDE_PILL.MIN_HEIGHT + HIDE_PILL.GAP) {
    const drawn = clamp(band - HIDE_PILL.GAP, HIDE_PILL.MIN_HEIGHT, HIDE_PILL.HEIGHT);
    const top = insetTop - drawn;
    return withTouch(HidePillZone.BAND, top, drawn, frame, top - (inkBottom ?? top), target);
  }
  const drawn = HIDE_PILL.MIN_HEIGHT;
  const above = rest - drawn;
  if (inkBottom === null) {
    return above < insetTop ? null : withTouch(HidePillZone.INSET, above, drawn, frame, 0, target);
  }
  // Ink lower than the least pill's top leaves no place clear of it.
  if (inkBottom > frame - drawn) return null;
  const top = Math.max(above, inkBottom);
  return withTouch(HidePillZone.INSET, top, drawn, frame, top - inkBottom, target);
};
