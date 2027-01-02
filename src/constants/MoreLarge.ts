/** More on a window with room for tiles that carry a live line. */
export const MORE_LARGE = {
  /** The most the text grows over the app's size. */
  scale: 1.4,
  /** Tiles a row; even, so none lies where a display folds. */
  columns: { upright: 2, turned: 4 },
  /** Between the tiles: the space token, and its points. */
  gap: { token: "$4", points: 16 },
  tile: {
    /** The narrowest tile that holds its words, at the base text size, in points. */
    words: 120,
    /** A tile's least height: its share of the window's shorter edge, and its most. */
    share: 0.25,
    most: 260,
  },
} as const;

/** Test ids for More's large layout. */
export const MORE_PART = { REMINDERS: "more-reminders" } as const;
