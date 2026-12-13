import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { GestureDetector, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { screenReaderActivate } from "@/components/ui/hold-to-confirm/useHold";
import { PRESSED_OPACITY } from "@/components/ui/pressable";
import { READER_TAP } from "@/constants/AthkarSession";

type ReaderTapProps = {
  testID: string;
  /** The tap's id for gesture tests. */
  gestureTestID: string;
  label: string;
  hint: string;
  /** Takes no count, as while audio owns it. */
  disabled: boolean;
  /** The surface's scale under a finger. */
  pressScale: number;
  onCount: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

// Counts a tap anywhere on it. A native tap holds no JS responder, so a
// scroll inside still scrolls on iOS, where a held responder stops it.
export const ReaderTap = ({
  testID,
  gestureTestID,
  label,
  hint,
  disabled,
  pressScale,
  onCount,
  style,
  children,
}: ReaderTapProps) => {
  const pressed = useSharedValue(false);
  const tap = useTapGesture({
    testID: gestureTestID,
    runOnJS: true,
    enabled: !disabled,
    maxDistance: READER_TAP.SLOP,
    maxDuration: READER_TAP.MAX_HOLD_MS,
    onBegin: () => pressed.set(true),
    onFinalize: () => pressed.set(false),
    onActivate: onCount,
  });
  const look = useAnimatedStyle(() =>
    pressed.get()
      ? { opacity: PRESSED_OPACITY, transform: [{ scale: pressScale }] }
      : { opacity: 1, transform: [{ scale: 1 }] }
  );
  // A disabled tap lists no action and ignores a screen reader's activate.
  const activate = screenReaderActivate(() => {
    if (!disabled) onCount();
  });

  return (
    <GestureDetector gesture={tap}>
      <Animated.View
        testID={testID}
        style={[style, look]}
        accessible
        role="button"
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityState={{ disabled }}
        {...activate}
        accessibilityActions={disabled ? undefined : activate.accessibilityActions}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
};
