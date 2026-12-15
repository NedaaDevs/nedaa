import { getTokenValue } from "tamagui";

import { SCREEN_GUTTER } from "@/components/ui/screen-content";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { EXPANDED_MIN_DP } from "@/hooks/useDeviceClass";
import { endRoomOf, styleOf, type HostElement } from "@/test-helpers/text";

// IBM Plex Sans SemiBold advances, in ems: the widest figure and period.
const FIGURE_EM = 2.718; // "12:16", tabular
const PERIOD_EM = 1.492; // "AM"

/** Widths five cards share: the widest column, the narrowest window. */
export const ROW_WIDTH = {
  WIDEST: EXPANDED_WIDTH.COLUMN,
  NARROWEST: EXPANDED_MIN_DP,
} as const;

export type RowWidth = (typeof ROW_WIDTH)[keyof typeof ROW_WIDTH];

/** One of five cards across a width, less its gutters and the cards' gaps. */
const cardWidthIn = (width: RowWidth) =>
  (width -
    2 * Number(getTokenValue(SCREEN_GUTTER, "space")) -
    4 * Number(getTokenValue("$2.5", "space"))) /
  5;

/** The gap of the row that holds the figure. */
const gapAround = (node: HostElement) => {
  for (let at = node.parent; at; at = at.parent) {
    const gap = styleOf(at)?.gap;
    if (gap !== undefined) return Number(gap);
  }
  return 0;
};

/** The widest time's line in a row card, and the card's room for it. */
export const rowLineOf = (
  card: HostElement,
  figure: HostElement,
  period: HostElement,
  width: RowWidth
) => {
  const { paddingLeft, paddingRight, paddingHorizontal } = styleOf(card);
  const room =
    cardWidthIn(width) -
    Number(paddingLeft ?? paddingHorizontal) -
    Number(paddingRight ?? paddingHorizontal);
  const line =
    FIGURE_EM * Number(styleOf(figure).fontSize) +
    endRoomOf(figure) +
    gapAround(figure) +
    PERIOD_EM * Number(styleOf(period).fontSize) +
    endRoomOf(period);
  return { line, room };
};
