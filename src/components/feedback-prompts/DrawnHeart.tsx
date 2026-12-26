import { useEffect, useEffectEvent } from "react";
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { resolveIconSize } from "@/components/ui/icon/sizing";
import { STEP_MOTION } from "@/constants/Onboarding";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Lucide's heart outline, in its 24-unit box. */
const OUTLINE =
  "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5";
/** Longer than the outline, so one dash hides or covers all of it. */
const DASH = 72;
const SIZE = resolveIconSize("2xl");
const DRAW_MS = 700;
const FILL_MS = 260;
const CURVE = Easing.out(Easing.cubic);

/** A heart whose outline is drawn, then filled; whole at once with motion off. */
export const DrawnHeart = ({ color }: { color: string }) => {
  const reduced = useReducedMotion();
  const drawn = useSharedValue(reduced ? 1 : 0);
  const filled = useSharedValue(reduced ? 1 : 0);

  const draw = useEffectEvent(() => {
    if (reduced) return;
    // After the page has moved in, so the line is seen from its start.
    const wait = STEP_MOTION.FORWARD_MS;
    drawn.set(withDelay(wait, withTiming(1, { duration: DRAW_MS, easing: CURVE })));
    filled.set(withDelay(wait + DRAW_MS, withTiming(1, { duration: FILL_MS })));
  });
  useEffect(() => {
    draw();
  }, []);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: DASH * (1 - drawn.get()),
    fillOpacity: filled.get(),
  }));

  return (
    <Svg
      width={SIZE}
      height={SIZE}
      viewBox="0 0 24 24"
      accessibilityElementsHidden
      importantForAccessibility="no">
      <AnimatedPath
        d={OUTLINE}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={DASH}
        fill={color}
        animatedProps={animatedProps}
      />
    </Svg>
  );
};
