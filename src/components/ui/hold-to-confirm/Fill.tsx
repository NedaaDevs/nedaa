import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { HOLD_SWEEP_OPACITY } from "@/components/ui/hold-to-confirm/colors";

type Props = {
  holding: boolean;
  durationMs: number;
  color: string;
  /** How long it drains when the hold ends; without it, it snaps back. */
  drainMs?: number;
};

/** Grows from the start edge across the hold, and empties when the hold ends. */
export const Fill = ({ holding, durationMs, color, drainMs }: Props) => {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (holding) {
      // Each hold starts empty, though a drain may still be under way.
      progress.set(0);
      // The fill shows how long is left, so it runs under Reduce Motion too.
      progress.set(
        withTiming(1, {
          duration: durationMs,
          easing: Easing.linear,
          reduceMotion: ReduceMotion.Never,
        })
      );
      return;
    }
    cancelAnimation(progress);
    // The drain only tidies up, so Reduce Motion may snap it.
    progress.set(drainMs ? withTiming(0, { duration: drainMs }) : 0);
  }, [holding, durationMs, drainMs, progress]);

  const width = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          top: 0,
          bottom: 0,
          start: 0,
          backgroundColor: color,
          opacity: HOLD_SWEEP_OPACITY,
        },
        width,
      ]}
    />
  );
};
