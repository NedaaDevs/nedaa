import { LIST_ROW_STYLE, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ALARM_HUB_PART, RING_TIME_SIZE, type RingTimeSize } from "@/constants/AlarmHub";
import type { AlarmRingTime } from "@/hooks/useAlarmRingTime";

const ROW_STATUS = LIST_ROW_STYLE[LIST_ROW_VARIANT.GROUPED].status;

type Props = {
  ring: AlarmRingTime;
  /** Compact stacks the time over its day; full draws them as one line. */
  size: RingTimeSize;
};

/** When an alarm next rings, drawn alike wherever it is shown. */
export const RingTime = ({ ring, size }: Props) =>
  size === RING_TIME_SIZE.COMPACT ? (
    <VStack alignItems="flex-end" flexShrink={0}>
      <Text
        testID={ALARM_HUB_PART.RING_TIME}
        size="label"
        fontWeight="600"
        color="$fg"
        numeric
        numberOfLines={1}>
        {ring.time.shown}
      </Text>
      <Text testID={ALARM_HUB_PART.RING_DAY} {...ROW_STATUS} color="$accentText" numberOfLines={1}>
        {ring.day}
      </Text>
    </VStack>
  ) : (
    <Text
      testID={ALARM_HUB_PART.RING_LINE}
      size="xl"
      bold
      typography="title"
      color="$fg"
      numeric
      flexShrink={1}>
      {ring.line.shown}
    </Text>
  );
