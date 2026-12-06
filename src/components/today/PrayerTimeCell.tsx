import type { ComponentProps } from "react";
import Animated from "react-native-reanimated";

import { Text, type TextSize } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { PRAYER_TIME_CELL_SIZE, type PrayerTimeCellSize } from "@/constants/Prayer";

/** The text size of a cell's name and time, for each cell size. */
export const PRAYER_TIME_CELL_TEXT: Record<PrayerTimeCellSize, { name: TextSize; time: TextSize }> =
  {
    [PRAYER_TIME_CELL_SIZE.REGULAR]: { name: "xs", time: "sm" },
    [PRAYER_TIME_CELL_SIZE.LARGE]: { name: "helper", time: "headline" },
  };

type Props = {
  name: string;
  /** The time as drawn, in the reader's clock and digits. */
  time: string;
  size?: PrayerTimeCellSize;
  /** Centres both lines in the cell. */
  centered?: boolean;
  /** Draws the time quiet, as while it loads. */
  muted?: boolean;
  /** A motion of the time alone, such as its fade. */
  timeStyle?: ComponentProps<typeof Animated.View>["style"];
  timeTestID?: string;
};

/** One prayer's name over its time, in a row of the day's times. */
export const PrayerTimeCell = ({
  name,
  time,
  size = PRAYER_TIME_CELL_SIZE.REGULAR,
  centered = false,
  muted = false,
  timeStyle,
  timeTestID,
}: Props) => (
  <VStack flex={1} alignItems={centered ? "center" : undefined}>
    <Text size={PRAYER_TIME_CELL_TEXT[size].name} color="$mutedSky">
      {name}
    </Text>
    <Animated.View style={timeStyle}>
      <Text
        testID={timeTestID}
        size={PRAYER_TIME_CELL_TEXT[size].time}
        fontWeight="600"
        numeric
        color={muted ? "$mutedSky" : "$fg"}>
        {time}
      </Text>
    </Animated.View>
  </VStack>
);
