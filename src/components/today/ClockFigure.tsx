import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";

/** Where a prayer's time is drawn: Today's card, a card in Today's one long row,
 * the prayer's sheet, or a small cell in a row of the day's times. */
export const CLOCK_FIGURE_SIZE = {
  CARD: "card",
  ROW: "row",
  SHEET: "sheet",
  CELL: "cell",
} as const;

export type ClockFigureSize = (typeof CLOCK_FIGURE_SIZE)[keyof typeof CLOCK_FIGURE_SIZE];

/** Each size's figure and period text sizes, and the gap between them. */
export const CLOCK_FIGURE_LOOK = {
  [CLOCK_FIGURE_SIZE.CARD]: { figure: "headline", period: "helper", gap: "$1" },
  // At the default text size, the widest time keeps one line in a full column's row.
  [CLOCK_FIGURE_SIZE.ROW]: { figure: "xl", period: "helper", gap: "$1" },
  [CLOCK_FIGURE_SIZE.SHEET]: { figure: "figure", period: "label", gap: "$1.5" },
  [CLOCK_FIGURE_SIZE.CELL]: { figure: "sm", period: "2xs", gap: "$0.5" },
} as const;

type Props = {
  figure: string;
  /** The 12-hour mark; empty on a 24-hour clock. */
  period: string;
  size: ClockFigureSize;
  /** The figure's ink; a card dims it for a past prayer, a cell while it loads. */
  color?: "$fg" | "$mutedSky";
  /** The time in words; given, the row is one stop for a screen reader. */
  spoken?: string;
  /** Centres each line, so a wrapped period sits under the figure's middle. */
  centered?: boolean;
};

/** A prayer's clock time: the figure, with its AM/PM mark beside it. Only the
 * sheet's period is quiet and kept on the figure's line; in a card or a cell the
 * period takes the figure's ink and wraps under it when the space is narrow. */
export const ClockFigure = ({
  figure,
  period,
  size,
  color = "$fg",
  spoken,
  centered = false,
}: Props) => {
  const look = CLOCK_FIGURE_LOOK[size];
  const sheet = size === CLOCK_FIGURE_SIZE.SHEET;
  // In a row card the gap is the figure's end room, so the time keeps its line.
  const fitted = size === CLOCK_FIGURE_SIZE.ROW && period !== "";
  return (
    <HStack
      accessible={spoken !== undefined}
      accessibilityLabel={spoken}
      alignItems="baseline"
      justifyContent={centered ? "center" : undefined}
      gap={look.gap}
      flexWrap={sheet ? "nowrap" : "wrap"}>
      <Text
        size={look.figure}
        fontWeight="600"
        typography="title"
        numeric
        glyph={fitted}
        color={color}>
        {figure}
      </Text>
      {period ? (
        <Text
          size={look.period}
          fontWeight="600"
          typography="title"
          color={sheet ? "$muted" : color}>
          {period}
        </Text>
      ) : null}
    </HStack>
  );
};
