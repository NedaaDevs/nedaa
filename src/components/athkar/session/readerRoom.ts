// The athkar reader's room rule: the dhikr takes the room the page leaves, never
// under a floor of lines, and Classic's ring steps down before the page scrolls.
// While a look is tried, the floor drops so the preview shows the count.
import { PixelRatio } from "react-native";

import { dhikrLineHeight } from "@/components/athkar/AthkarTextDisplay";
import { EDGE_FADE_LENGTH } from "@/components/ui/edge-fade-scroll";
import { ringDiameter } from "@/components/ui/ring";

/** Lines of the dhikr a reader keeps however short its screen. */
export const DHIKR_FLOOR_LINES = { READING: 3, TRYING: 1 } as const;

/**
 * The text box's floor at text scale `m`: its lines, clear of the fades at
 * both ends. A look being tried keeps one line, so its count stays in view.
 */
export const dhikrTextFloor = (m: number, trying = false) =>
  (trying ? DHIKR_FLOOR_LINES.TRYING : DHIKR_FLOOR_LINES.READING) *
    dhikrLineHeight("headline") *
    m +
  2 * EDGE_FADE_LENGTH;

/** Classic's count ring: full size, or the size a short card takes. */
export const CLASSIC_RING = { FULL: "lg", COMPACT: "compact" } as const;

export type ClassicRing = (typeof CLASSIC_RING)[keyof typeof CLASSIC_RING];

/** Heights measured on a reader's page. */
export type ReaderRoom = {
  /** The page's visible height. */
  view: number;
  /** The content's own height, never stretched to the page; past `view` it scrolls. */
  content: number;
  /** The text box's height. */
  text: number;
};

/** Heights measured on Classic's page, with the ring drawn when they were. */
export type ClassicRoom = ReaderRoom & { ring: ClassicRing };

/**
 * The text box's height: the room the rest of the page leaves, never under
 * `floor`. The room is cut to the pixel grid, so a sub-pixel change in the
 * rest keeps the box still.
 * None until every height is measured.
 */
export const dhikrTextCap = ({ view, content, text }: ReaderRoom, floor: number) =>
  view === 0 || content === 0 || text === 0
    ? undefined
    : Math.max(floor, toPixelBelow(view - (content - text)));

/** The pixel edge at or under `points`: the box never outgrows its room. */
const toPixelBelow = (points: number) => {
  const ratio = PixelRatio.get();
  // The margin absorbs float residue on a value already on the grid.
  return Math.floor(points * ratio + 1e-6) / ratio;
};

const RING_SAVING = ringDiameter(CLASSIC_RING.FULL) - ringDiameter(CLASSIC_RING.COMPACT);

/**
 * The full ring while the text keeps its floor beside it at text scale `m`; the
 * compact one otherwise. Until every height is measured, the ring stays as drawn.
 */
export const classicRingFor = ({ view, content, text, ring }: ClassicRoom, m: number) => {
  if (view === 0 || content === 0 || text === 0) return ring;
  // Everything but the text, counted with the full ring.
  const fixed = content - text + (ring === CLASSIC_RING.COMPACT ? RING_SAVING * m : 0);
  return view - fixed >= dhikrTextFloor(m) ? CLASSIC_RING.FULL : CLASSIC_RING.COMPACT;
};
