/** The widest each surface draws on an expanded window, in points; centred beyond. */
export const EXPANDED_WIDTH = {
  /** A screen's content column, and the bars that line up with it. */
  COLUMN: 600,
  /** A sheet presented as a dialog, and the toast. */
  DIALOG: 540,
  /** The floating tab bar. */
  TAB_BAR: 420,
} as const;

export type ExpandedWidth = (typeof EXPANDED_WIDTH)[keyof typeof EXPANDED_WIDTH];
