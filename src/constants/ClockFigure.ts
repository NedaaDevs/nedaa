/** Where a prayer's time is drawn: Today's card, a card in Today's one long row,
 * the prayer's sheet, or a small cell in a row of the day's times. */
export const CLOCK_FIGURE_SIZE = {
  CARD: "card",
  ROW: "row",
  SHEET: "sheet",
  CELL: "cell",
} as const;

export type ClockFigureSize = (typeof CLOCK_FIGURE_SIZE)[keyof typeof CLOCK_FIGURE_SIZE];
