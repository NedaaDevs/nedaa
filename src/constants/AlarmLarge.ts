/** The ringing screen on a window with room for a large ring, as shares and multiples. */
export const ALARM_LARGE = {
  ring: {
    /** The ring's share of the frame, over the controls. */
    across: 0.56,
    /** The ring's share of the window's height. */
    tall: { stacked: 0.42, beside: 0.52 },
    /** The height kept under a stacked ring, in points; `text` grows with the text size. */
    under: { fixed: 345, text: 90 },
    /** The most times a phone's ring it grows. */
    most: 1.8,
  },
  /** The most a text size adds to words inside the ring, so none crosses it. */
  words: 1.3,
  /** The time's growth against the ring's, so the widest time fits its room unshrunk. */
  time: 0.68,
  /** The time's least size in points: the most iOS gives text fitted to its box. */
  timeLeast: 96,
  /** The most times a phone's board it grows. */
  board: 1.45,
  /** The height a phone-sized task fills beside the ring, in points. */
  boardTall: 712,
  /** The widest column, and the room kept outside it when stacked, in points. */
  column: { stacked: 640, beside: 560, outside: 120 },
} as const;
