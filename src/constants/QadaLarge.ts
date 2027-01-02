/** The Qada home on a window with room for a larger counter and its ledger. */
export const QADA_LARGE = {
  /** The figure's type size in points: its share of the window's height, and its most. */
  figure: { share: 0.28, most: 300 },
  /** The empty part of the figure's line, above its digits and below, as a share of the type size. */
  clear: 0.2,
  /** The longest count with no thousands comma, which hangs below the digits. */
  plain: 999,
  /** A digit's width at its widest, as a share of the type size, and the fewest to leave room for. */
  digit: { share: 0.64, least: 2 },
  /** The most the text grows over the app's size. */
  scale: 1.4,
  /** The record button's height before the text grows, in points. */
  button: 56,
  /** The record button's share of the column, beside the figure. */
  action: 0.46,
  /** Between the figure and the button, in points. */
  gap: 24,
} as const;
