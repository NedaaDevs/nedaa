/** The Qibla screen on a window with room for a large dial, in points. */
export const QIBLA_LARGE = {
  /** The widest dial, over the words or beside them. */
  dial: { stacked: 560, beside: 600 },
  /** The height the page needs besides the dial, at the base text size. */
  rest: { stacked: 578, beside: 280 },
  /** The widest column of words beside the dial. */
  words: 440,
  /** The shorter edge from which the words take their largest size. */
  roomyFrom: 800,
} as const;

/** Test ids for the large layout's parts. */
export const QIBLA_LARGE_PART = { ROOT: "qibla-large" } as const;
