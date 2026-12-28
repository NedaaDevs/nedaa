import { DURATION_MS } from "@/constants/Motion";

export const QURAN_REVEAL_ID = "quran-reveal";

/** Which way the paper is going. */
export const REVEAL = { OPEN: "open", CLOSE: "close" } as const;
export type Reveal = (typeof REVEAL)[keyof typeof REVEAL];

export const QURAN_REVEAL_MS = {
  /** The paper growing over the screen, and shrinking back. */
  GROW: DURATION_MS.GENTLE,
  SHRINK: DURATION_MS.GENTLE,
  /** The paper lifting off the page, or settling over it. */
  LIFT: DURATION_MS.QUICK,
  COVER: 110,
  /** The longest the paper waits for a page; the reader shows its own wait. */
  PAGE_WAIT: 700,
} as const;

/** The paper's first radius in points: the tab's icon. */
export const REVEAL_FROM_RADIUS = 26;

/** Where the paper grows from when no press says: above the screen's foot. */
export const REVEAL_FOOT_OFFSET = 56;

/** The app is this long at rest before the reader mounts behind it. */
export const QURAN_PRELOAD_AFTER_MS = 1200;
