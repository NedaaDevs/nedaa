import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { FOLD_AXIS } from "@/constants/Fold";
import { PANES, PANE_WIDTH } from "@/constants/Panes";
import type { FoldBand } from "@/hooks/useFold";

export type PaneRoom = {
  /** The width it draws in: the window's, or a pane's. */
  width: number;
  /** The side insets the app's frame pads; none inside a pane. */
  insets: { left: number; right: number };
  /** The text size multiplier: larger text needs wider panes. */
  textScale: number;
  /** The fold, measured from the frame's reading-start edge; none inside a pane. */
  fold?: FoldBand;
};

/** One pane, or two measured in the frame from the side reading starts on. */
export type PaneLayout =
  | { panes: typeof PANES.ONE }
  | { panes: typeof PANES.TWO; lead: number; start: number; gap: number; end: number };

const ONE: PaneLayout = { panes: PANES.ONE };

/**
 * Two panes split at a vertical fold, each filling its side, or one where a side is too narrow.
 * A fold narrower than the gap is widened to it around its middle, so the fold stays inside.
 */
const onFold = (frame: number, min: number, { start, size }: FoldBand): PaneLayout => {
  const gap = Math.max(size, PANE_WIDTH.GAP);
  const first = start - (gap - size) / 2;
  const second = frame - first - gap;
  if (first < min || second < min) return ONE;
  return { panes: PANES.TWO, lead: 0, start: first, gap, end: second };
};

/** Two panes where both are readable; on a vertical fold, the gap lies on it. */
export const paneLayout = ({ width, insets, textScale, fold }: PaneRoom): PaneLayout => {
  const frame = width - insets.left - insets.right;
  const min = PANE_WIDTH.MIN * textScale;
  // A horizontal fold leaves the left and right sides whole.
  if (fold?.axis === FOLD_AXIS.VERTICAL) return onFold(frame, min, fold);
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
