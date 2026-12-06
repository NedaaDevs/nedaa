import type { Ref } from "react";
import type { ViewInstance } from "react-native";

import { Fill } from "@/components/ui/hold-to-confirm/Fill";
import { screenReaderActivate, useHold } from "@/components/ui/hold-to-confirm/useHold";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { UMRAH_COUNT_COLORS } from "@/components/umrah/countColors";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useHaptic } from "@/hooks/useHaptic";

/** How long a press must last to count, and how fast the fill drains. */
export const COUNT_HOLD = { MS: 600, DRAIN_MS: 150 } as const;
const BUTTON_HEIGHT = 88;

const FILL = `$${UMRAH_COUNT_COLORS.fill}` as const;
const INK = `$${UMRAH_COUNT_COLORS.ink}` as const;

type Props = {
  /** What was done, such as "Round 3 done"; it is the spoken name too. */
  label: string;
  /** How to count it, under the label. */
  instruction: string;
  /** What a screen reader's double-tap does. */
  hint: string;
  onCount: () => void;
  /** The button's view, so reader focus can come back to it. */
  ref?: Ref<ViewInstance>;
};

/** Counts a lap after a short hold, so a jostle in the crowd counts nothing. */
export const UmrahCountButton = ({ label, instruction, hint, onCount, ref }: Props) => {
  const sweep = useThemeColor(`$${UMRAH_COUNT_COLORS.sweep}`);
  // A selection tap as the finger goes down; the count's own tap is light, so
  // the two read apart.
  const pressed = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  // The hold ends with the finger, or with the screen, so no count outlives either.
  const { active, pressProps } = useHold({
    durationMs: COUNT_HOLD.MS,
    onHeld: onCount,
    onStart: pressed,
  });

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      {...screenReaderActivate(onCount)}
      {...pressProps}
      minHeight={BUTTON_HEIGHT}
      justifyContent="center"
      paddingHorizontal="$group"
      paddingVertical="$2"
      borderRadius="$control"
      overflow="hidden"
      backgroundColor={FILL}>
      <Fill
        holding={active}
        durationMs={COUNT_HOLD.MS}
        drainMs={COUNT_HOLD.DRAIN_MS}
        color={sweep}
      />
      <VStack pointerEvents="none" alignItems="center">
        <Text size="headline" bold color={INK} textAlign="center">
          {label}
        </Text>
        <Text size="label" fontWeight="500" color={INK} textAlign="center">
          {instruction}
        </Text>
      </VStack>
    </Pressable>
  );
};
