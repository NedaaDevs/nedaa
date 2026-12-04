import type { ComponentProps } from "react";
import { Alert } from "react-native";

import { Fill } from "@/components/ui/hold-to-confirm/Fill";
import { HOLD_TO_CONFIRM_COLORS } from "@/components/ui/hold-to-confirm/colors";
import { screenReaderActivate, useHold } from "@/components/ui/hold-to-confirm/useHold";
import { Icon } from "@/components/ui/icon";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";

/** The default hold, and the haptic tick while it runs. */
export const HOLD = { DEFAULT_MS: 3000, TICK_MS: 500 } as const;

const FILL = `$${HOLD_TO_CONFIRM_COLORS.fill}` as const;
const INK = `$${HOLD_TO_CONFIRM_COLORS.ink}` as const;

type ScreenReaderConfirm = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
};

type Props = {
  label: string;
  onConfirm: () => void;
  /** How long the press must last. */
  durationMs?: number;
  icon?: ComponentProps<typeof Icon>["as"];
  /** Shows a spinner, cancels a hold and refuses a new one, e.g. while the confirmed work runs. */
  busy?: boolean;
  /** A screen reader takes the touch, so it confirms in this dialog instead. */
  screenReaderConfirm: ScreenReaderConfirm;
};

/** A destructive action that runs after a full hold, or after a dialog under a screen reader. */
export const HoldToConfirm = ({
  label,
  onConfirm,
  durationMs = HOLD.DEFAULT_MS,
  icon,
  busy,
  screenReaderConfirm,
}: Props) => {
  const warn = useHaptic(HAPTIC_FEEDBACK.WARNING);
  const tick = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  const sweepColor = useThemeColor(`$${HOLD_TO_CONFIRM_COLORS.sweep}`);

  const { active, pressProps } = useHold({
    durationMs,
    onHeld: onConfirm,
    enabled: !busy,
    onStart: warn,
    tick: { ms: HOLD.TICK_MS, onTick: tick },
  });

  const askToConfirm = () => {
    if (busy) return;
    Alert.alert(screenReaderConfirm.title, screenReaderConfirm.message, [
      { text: screenReaderConfirm.cancelLabel, style: "cancel" },
      { text: screenReaderConfirm.confirmLabel, style: "destructive", onPress: onConfirm },
    ]);
  };

  return (
    <Pressable
      accessibilityLabel={label}
      {...screenReaderActivate(askToConfirm)}
      // Busy, not disabled: a disabled frame drops its press-out, and a hold would outlive the finger.
      accessibilityState={{ busy: Boolean(busy) }}
      {...pressProps}
      justifyContent="center"
      paddingHorizontal="$group"
      borderRadius="$control"
      overflow="hidden"
      backgroundColor={FILL}>
      <Fill holding={active} durationMs={durationMs} color={sweepColor} />
      <HStack pointerEvents="none" alignItems="center" justifyContent="center" spacing="inline">
        {busy ? (
          <Spinner size="small" color={INK} />
        ) : (
          icon && <Icon as={icon} size="md" color={INK} />
        )}
        <Text fontWeight="500" color={INK}>
          {label}
        </Text>
      </HStack>
    </Pressable>
  );
};
