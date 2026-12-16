/** How a prayer card reads: passed, just come in, the one coming, or later. */
export const PRAYER_CARD_STATE = {
  PAST: "past",
  CURRENT: "current",
  NEXT: "next",
  FUTURE: "future",
} as const;

export type PrayerCardState = (typeof PRAYER_CARD_STATE)[keyof typeof PRAYER_CARD_STATE];

/** How a card sets its icon, name and time: icon beside name over time; all in a
 * column, for one long row; or name and time each under a column of the grid. */
export const PRAYER_CARD_LAYOUT = {
  CELL: "cell",
  STACKED: "stacked",
  JOINED: "joined",
} as const;

export type PrayerCardLayout = (typeof PRAYER_CARD_LAYOUT)[keyof typeof PRAYER_CARD_LAYOUT];

/** A Today prayer card's least height; no size token sits at 68. */
export const PRAYER_CELL_HEIGHT = 68;

/** The lit card's progress bar height; no size token sits at 3. */
export const PRAYER_BAR_HEIGHT = 3;

/** The bar's distance above the card's lower edge; no space token sits at 3. */
export const PRAYER_BAR_INSET = 3;
