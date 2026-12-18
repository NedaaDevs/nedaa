import { getTokenValue } from "tamagui";

import { SCREEN_GUTTER } from "@/components/ui/screen-content";
import { ICON_SIZES } from "@/components/ui/icon";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { PANE_WIDTH } from "@/constants/Panes";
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

/** Widths two cards share: a common narrow phone, the narrowest pane. */
export const PAIR_WIDTH = { PHONE: 360, PANE: PANE_WIDTH.MIN } as const;

export type PairWidth = (typeof PAIR_WIDTH)[keyof typeof PAIR_WIDTH];

/** One card of a row across a width, less its gutters and the cards' gaps. */
const cardWidthIn = (width: number, cards: number) =>
  (width -
    2 * Number(getTokenValue(SCREEN_GUTTER, "space")) -
    (cards - 1) * Number(getTokenValue("$2.5", "space"))) /
  cards;

/** The gap of the row that holds the figure. */
const gapAround = (node: HostElement) => {
  for (let at = node.parent; at; at = at.parent) {
    const gap = styleOf(at)?.gap;
    if (gap !== undefined) return Number(gap);
  }
  return 0;
};

/** The widest time's line, with its gap and the end rooms it keeps. */
const timeLine = (figure: HostElement, period: HostElement) =>
  FIGURE_EM * Number(styleOf(figure).fontSize) +
  endRoomOf(figure) +
  gapAround(figure) +
  PERIOD_EM * Number(styleOf(period).fontSize) +
  endRoomOf(period);

/** A card's width inside its side padding. */
const roomIn = (card: HostElement, width: number) => {
  const { paddingLeft, paddingRight, paddingHorizontal } = styleOf(card);
  return (
    width - Number(paddingLeft ?? paddingHorizontal) - Number(paddingRight ?? paddingHorizontal)
  );
};

/** The widest time's line in a row card, and the card's room for it. */
export const rowLineOf = (
  card: HostElement,
  figure: HostElement,
  period: HostElement,
  width: RowWidth
) => ({ line: timeLine(figure, period), room: roomIn(card, cardWidthIn(width, 5)) });

/** The widest time's line in one of two cards, and its room beside the icon. */
export const pairLineOf = (
  card: HostElement,
  figure: HostElement,
  period: HostElement,
  width: PairWidth
) => ({
  line: timeLine(figure, period),
  room:
    roomIn(card, cardWidthIn(width, 2)) - ICON_SIZES.md - Number(getTokenValue("$2.5", "space")),
});
