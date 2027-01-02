import type { ComponentProps } from "react";
import Animated from "react-native-reanimated";

import { ClockFigure } from "@/components/today/ClockFigure";
import { Text, type TextSize } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { CLOCK_FIGURE_SIZE, type ClockFigureSize } from "@/constants/ClockFigure";
import { PRAYER_TIME_CELL_SIZE, type PrayerTimeCellSize } from "@/constants/Prayer";

/** The name's text size and the time's clock size, for each cell size. */
export const PRAYER_TIME_CELL_TEXT: Record<
  PrayerTimeCellSize,
  { name: TextSize; clock: ClockFigureSize }
> = {
  [PRAYER_TIME_CELL_SIZE.REGULAR]: { name: "xs", clock: CLOCK_FIGURE_SIZE.CELL },
  [PRAYER_TIME_CELL_SIZE.LARGE]: { name: "helper", clock: CLOCK_FIGURE_SIZE.CARD },
};

type Props = {
  name: string;
  /** The time's digits, in the reader's clock and digits. */
  figure: string;
  /** The 12-hour mark; empty on a 24-hour clock or with no time. */
  period: string;
  size?: PrayerTimeCellSize;
  /** Centres both lines in the cell. */
  centered?: boolean;
  /** Draws the time quiet, as while it loads. */
  muted?: boolean;
  /** Draws both lines in the accent, for the prayer that is next. */
  lit?: boolean;
  /** A motion of the time alone, such as its fade. */
  timeStyle?: ComponentProps<typeof Animated.View>["style"];
  timeTestID?: string;
};

/** One prayer's name over its time, in a row of the day's times. The time is
 * drawn as Today's cards draw it, figure and AM/PM apart. */
export const PrayerTimeCell = ({
  name,
  figure,
  period,
  size = PRAYER_TIME_CELL_SIZE.REGULAR,
  centered = false,
  muted = false,
  lit = false,
  timeStyle,
  timeTestID,
}: Props) => (
  <VStack flex={1} alignItems={centered ? "center" : undefined}>
    <Text size={PRAYER_TIME_CELL_TEXT[size].name} color={lit ? "$accentText" : "$mutedSky"}>
      {name}
    </Text>
    <Animated.View testID={timeTestID} style={timeStyle}>
      <ClockFigure
        figure={figure}
        period={period}
        size={PRAYER_TIME_CELL_TEXT[size].clock}
        color={lit ? "$accentText" : muted ? "$mutedSky" : "$fg"}
        centered={centered}
      />
    </Animated.View>
  </VStack>
);
