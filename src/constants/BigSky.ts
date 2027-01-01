/** Today's layout on a window with room for a large bowl over one row of prayers. */
export const BIG_SKY = {
  /** The widest column, side gutters included. */
  column: 940,
  /** The narrowest frame that holds five cards in a row, at the base text size. */
  leastFrame: 640,
  /** The shortest window that shows the bowl and the prayers together. */
  leastHeight: 640,
  bowl: {
    /** The bowl's share of the window's height, and its limits. */
    share: 0.37,
    least: 300,
    most: 430,
    /** How far past a half circle's height a bowl stands: its crest and foot room, less the feet's inset. */
    footRise: 24,
    /** Between the count's button and the feet's names. */
    clear: 8,
  },
  card: {
    share: 0.115,
    least: 104,
    most: 148,
    /** The narrowest card that takes the large look, at the base text size. */
    largeFrom: 148,
  },
  other: {
    /** The height left under the prayers that lets Other Times stand open. */
    openFrom: 400,
    /** A column's least width at the base text size. */
    column: 280,
    /** Between the columns: the space token, and its points. */
    gap: { token: "$6", points: 24 },
    most: { upright: 2, turned: 3 },
  },
  /** A window at least this tall keeps the brand and a line for each date. */
  fullHeaderFrom: 1100,
} as const;
