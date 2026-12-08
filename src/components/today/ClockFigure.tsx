import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";

/** Where a prayer's time is drawn: Today's card, or the prayer's sheet. */
export const CLOCK_FIGURE_SIZE = { CARD: "card", SHEET: "sheet" } as const;

export type ClockFigureSize = (typeof CLOCK_FIGURE_SIZE)[keyof typeof CLOCK_FIGURE_SIZE];

/** Each size's figure and period text sizes, and the gap between them. */
export const CLOCK_FIGURE_LOOK = {
  [CLOCK_FIGURE_SIZE.CARD]: { figure: "headline", period: "helper", gap: "$1" },
  [CLOCK_FIGURE_SIZE.SHEET]: { figure: "figure", period: "label", gap: "$1.5" },
} as const;

type Props = {
  figure: string;
  /** The 12-hour mark; empty on a 24-hour clock. */
  period: string;
  size: ClockFigureSize;
  /** The figure's ink; the card dims it for a past prayer. */
  color?: "$fg" | "$mutedSky";
  /** The time in words; given, the row is one stop for a screen reader. */
  spoken?: string;
};

/** A prayer's clock time: the figure, with its AM/PM mark beside it. */
export const ClockFigure = ({ figure, period, size, color = "$fg", spoken }: Props) => {
  const look = CLOCK_FIGURE_LOOK[size];
  const card = size === CLOCK_FIGURE_SIZE.CARD;
  return (
    <HStack
      accessible={spoken !== undefined}
      accessibilityLabel={spoken}
      alignItems="baseline"
      gap={look.gap}
      flexWrap={card ? "wrap" : "nowrap"}>
      <Text size={look.figure} fontWeight="600" typography="title" numeric color={color}>
        {figure}
      </Text>
      {period ? (
        <Text
          size={look.period}
          fontWeight="600"
          typography="title"
          color={card ? color : "$muted"}>
          {period}
        </Text>
      ) : null}
    </HStack>
  );
};
