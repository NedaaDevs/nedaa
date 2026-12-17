import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { PANES, PANE_WIDTH } from "@/constants/Panes";

export type PaneRoom = {
  /** The width it draws in: the window's, or a pane's. */
  width: number;
  /** The side insets the app's frame pads; none inside a pane. */
  insets: { left: number; right: number };
  /** The text size multiplier: larger text needs wider panes. */
  textScale: number;
};

/** One pane, or two measured in the frame from the side reading starts on. */
export type PaneLayout =
  | { panes: typeof PANES.ONE }
  | { panes: typeof PANES.TWO; lead: number; start: number; gap: number; end: number };

const ONE: PaneLayout = { panes: PANES.ONE };

/** Two panes where both are readable. */
export const paneLayout = ({ width, insets, textScale }: PaneRoom): PaneLayout => {
  const frame = width - insets.left - insets.right;
  const min = PANE_WIDTH.MIN * textScale;
  const startMax = Math.min(PANE_WIDTH.START_MAX * textScale, EXPANDED_WIDTH.COLUMN);

  if (frame < 2 * min + PANE_WIDTH.GAP) return ONE;
  // Equal panes until the start is at its widest; the end takes the odd point.
  const start = Math.min(Math.floor((frame - PANE_WIDTH.GAP) / 2), startMax);
  const end = Math.min(frame - PANE_WIDTH.GAP - start, EXPANDED_WIDTH.COLUMN);
  return {
    panes: PANES.TWO,
    lead: Math.floor((frame - start - PANE_WIDTH.GAP - end) / 2),
    start,
    gap: PANE_WIDTH.GAP,
    end,
  };
};
