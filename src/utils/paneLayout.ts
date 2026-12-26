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

/** One pane or two, measured in the frame from the side reading starts on. */
export type PaneLayout =
  | { panes: typeof PANES.ONE; lead: number; width: number }
  | {
      panes: typeof PANES.TWO;
      lead: number;
      start: number;
      gap: number;
      end: number;
      /** The gap lies on a fold, so neither pane may grow or move. */
      onFold?: true;
    };

/** The narrowest readable pane away from a fold. */
export const narrowestPane = (textScale = 1) => PANE_WIDTH.MIN * textScale;

/** How far a sheet keeps from the middle of a line; `foldSize` is 0 off a fold. */
export const paneReach = (foldSize = 0) => Math.max(foldSize / 2, PANE_WIDTH.GAP);

/**
 * Equal panes, each as wide as the fold's narrower side; the spare room stays
 * outside them. Below the narrowest pane, one keeps to the wider side.
 * A fold narrower than the gap is widened to it around its middle.
 */
const besideFold = (frame: number, { start, size }: FoldBand): PaneLayout => {
  const gap = Math.max(size, PANE_WIDTH.GAP);
  const first = start - (gap - size) / 2;
  const second = frame - first - gap;
  const pane = Math.min(first, second);
  if (pane >= PANE_WIDTH.FOLD_MIN)
    return { panes: PANES.TWO, lead: first - pane, start: pane, gap, end: pane, onFold: true };
  return first > second
    ? { panes: PANES.ONE, lead: 0, width: first }
    : { panes: PANES.ONE, lead: first + gap, width: second };
};

/** Two panes where both are readable; on a vertical fold, the gap lies on it. */
export const paneLayout = ({ width, insets, textScale, fold }: PaneRoom): PaneLayout => {
  const frame = width - insets.left - insets.right;
  // A horizontal fold leaves the left and right sides whole.
  if (fold?.axis === FOLD_AXIS.VERTICAL) return besideFold(frame, fold);
  const min = narrowestPane(textScale);
  const startMax = Math.min(PANE_WIDTH.START_MAX * textScale, EXPANDED_WIDTH.COLUMN);

  if (frame < 2 * min + PANE_WIDTH.GAP) return { panes: PANES.ONE, lead: 0, width: frame };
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
