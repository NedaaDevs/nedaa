import { StyleSheet, View } from "react-native";

import { CountFigure } from "@/components/athkar/looks/classic/CountFigure";
import { CLASSIC_RING, type ClassicRing } from "@/components/athkar/session/readerRoom";
import { Box } from "@/components/ui/box";
import { type DigitTextProps } from "@/components/ui/digit-reserve";
import { Pressable } from "@/components/ui/pressable";
import { Ring, ringDiameter } from "@/components/ui/ring";
import { Text } from "@/components/ui/text";
import { useTextScale } from "@/hooks/useTextScale";

/** Test ids for the ring's parts. */
export const COUNT_RING_PART = {
  RING: "count-ring",
  DIGIT_SIZER: "count-ring-digit-sizer",
} as const;

/** The count's figure at each ring size. */
const NUMBER: Record<ClassicRing, DigitTextProps> = {
  [CLASSIC_RING.FULL]: { size: "5xl", fontWeight: "600", color: "$fg", numeric: true },
  [CLASSIC_RING.COMPACT]: { size: "4xl", fontWeight: "600", color: "$fg", numeric: true },
};
const PRESSED_SCALE = 0.96;

type Props = {
  count: number;
  target: number;
  /** The count and the target as written, in the reader's digits. */
  countText: string;
  targetText: string;
  /** The target under the count, such as "of 33". */
  ofTarget: string;
  size: ClassicRing;
  /** What a screen reader says for the value, such as "2 / 3". */
  valueText: string;
  /** Dims the ring: something else counts. */
  disabled: boolean;
  /** The count is settled: a press does nothing and the ring keeps its look. */
  held: boolean;
  /** What a press does, or why it does nothing. */
  hint: string;
  accessibilityLabel: string;
  onPress: () => void;
};

/** The count of the current dhikr, and the button that adds one. */
export const CountRing = ({
  count,
  target,
  countText,
  targetText,
  ofTarget,
  size,
  valueText,
  disabled,
  held,
  hint,
  accessibilityLabel,
  onPress,
}: Props) => {
  // The ring grows with the text it holds.
  const scale = useTextScale();
  const diameter = ringDiameter(size, scale);
  return (
    <Pressable
      testID={COUNT_RING_PART.RING}
      alignSelf="center"
      width={diameter}
      height={diameter}
      borderRadius="$pill"
      backgroundColor="$pressed"
      alignItems="center"
      justifyContent="center"
      pressStyle={held ? undefined : { scale: PRESSED_SCALE }}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={hint}
      accessibilityValue={{ text: valueText }}
      accessibilityState={{ disabled: disabled || held }}
      onPress={held ? undefined : onPress}>
      <View style={StyleSheet.absoluteFill}>
        <Ring
          progress={target > 0 ? count / target : 0}
          size={size}
          scale={scale}
          color="$accent"
        />
      </View>
      <Box alignItems="center">
        <CountFigure
          countText={countText}
          targetText={targetText}
          textProps={NUMBER[size]}
          digitTestID={COUNT_RING_PART.DIGIT_SIZER}
        />
      </Box>
      <Text size="helper" fontWeight="500" color="$muted" numeric>
        {ofTarget}
      </Text>
    </Pressable>
  );
};
