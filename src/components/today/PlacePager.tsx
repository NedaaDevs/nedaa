import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { DURATION_MS, SPRING } from "@/constants/Motion";
import { PLACE_SWIPE, PLACES_PART } from "@/constants/Places";
import { useRTL } from "@/contexts/RTLContext";
import { useHaptic } from "@/hooks/useHaptic";
import { usePlacePages } from "@/hooks/usePlacePages";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = {
  /** Fills the height its scroll view has to spare. */
  grow?: number;
  children: ReactNode;
};

/** Today's page, which a sideways swipe turns to the next place's; the sky stays and fades. */
export const PlacePager = ({ grow, children }: Props) => {
  const { ids, index, turnTo } = usePlacePages();
  const { width } = useWindowDimensions();
  const { isRTL } = useRTL();
  const reduced = useReducedMotion();
  const haptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const shift = useSharedValue(0);
  // The side the next page comes in from, until it has; 0 when no swipe turned it.
  const entering = useRef(0);

  // Worklets cannot read React state, so what they need lives in shared values.
  const page = useSharedValue({ index, last: ids.length - 1, width, reduced, next: 1 });
  useEffect(() => {
    // Reading on goes left to right, so the next place is under the left drag; mirrored in RTL.
    page.set({ index, last: ids.length - 1, width, reduced, next: isRTL ? 1 : -1 });
  }, [page, index, ids.length, width, reduced, isRTL]);

  const turn = (to: number, side: number) => {
    entering.current = side;
    void haptic();
    turnTo(to);
  };

  // Before paint, so the new place's page is never drawn at the old one's spot.
  useLayoutEffect(() => {
    const side = entering.current;
    entering.current = 0;
    if (side === 0 || reduced) {
      shift.set(0);
      return;
    }
    shift.set(side * width * PLACE_SWIPE.enterShare);
    shift.set(withSpring(0, SPRING.SETTLE));
  }, [index, width, reduced, shift]);

  const pan = usePanGesture({
    testID: PLACES_PART.PAGER,
    enabled: ids.length > 1,
    maxPointers: 1,
    activeOffsetX: [-PLACE_SWIPE.start, PLACE_SWIPE.start],
    // A vertical move first hands the touch to the scrolling page.
    failOffsetY: [-PLACE_SWIPE.start, PLACE_SWIPE.start],
    onUpdate: ({ translationX }) => {
      const at = page.get();
      if (at.reduced) return;
      const to = at.index + (translationX * at.next > 0 ? 1 : -1);
      const past = to < 0 || to > at.last;
      shift.set(past ? translationX * PLACE_SWIPE.edgeGive : translationX);
    },
    onDeactivate: ({ translationX, velocityX, canceled }) => {
      const at = page.get();
      const far = Math.abs(translationX) > at.width * PLACE_SWIPE.turnShare;
      const fast = Math.abs(velocityX) > PLACE_SWIPE.turnVelocity && velocityX * translationX > 0;
      const to = at.index + (translationX * at.next > 0 ? 1 : -1);
      if (canceled || !(far || fast) || to < 0 || to > at.last) {
        shift.set(at.reduced ? 0 : withSpring(0, SPRING.SETTLE));
        return;
      }
      const side = Math.sign(translationX);
      if (at.reduced) {
        scheduleOnRN(turn, to, 0);
        return;
      }
      shift.set(
        withTiming(side * at.width, { duration: DURATION_MS.QUICK }, (finished) => {
          // A new drag took the page over, and ends it itself.
          if (finished) scheduleOnRN(turn, to, -side);
        })
      );
    },
  });

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: shift.get() }],
    opacity: 1 - Math.min(1, Math.abs(shift.get()) / page.get().width),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View testID={PLACES_PART.PAGER} style={[{ flexGrow: grow }, moved]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
};
