import { useCallback, useEffect } from "react";
import { usePanGesture } from "react-native-gesture-handler";
import {
  cancelAnimation,
  scrollTo,
  useAnimatedReaction,
  useSharedValue,
  withDecay,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";

import { SCROLL_DRAG } from "@/components/quran/engine/EnginePageScroller";
import { CONTINUOUS_PAN_GESTURE } from "@/constants/QuranEngine";
import type { useAutoScroll } from "@/hooks/useAutoScroll";

type Scroll = Pick<
  ReturnType<typeof useAutoScroll<number>>,
  "animatedRef" | "glideTarget" | "interacting" | "liveOffset"
>;

// The vertical drag claims the touch before the engine page's pan on iOS.
export const useContinuousPan = (
  { animatedRef, glideTarget, interacting, liveOffset }: Scroll,
  endOffset: number,
  enabled: boolean
) => {
  const origin = useSharedValue(0);
  const offset = useSharedValue<number | null>(null);
  const coasting = useSharedValue(false);

  useAnimatedReaction(
    () => offset.get(),
    (next) => {
      if (next === null) return;
      glideTarget.set(next);
      scrollTo(animatedRef, 0, next, false);
    }
  );

  const stopPan = useCallback(() => {
    scheduleOnUI(() => {
      "worklet";
      cancelAnimation(offset);
      offset.set(null);
      coasting.set(false);
      interacting.set(false);
    });
  }, [coasting, interacting, offset]);

  useEffect(() => {
    if (!enabled) stopPan();
  }, [enabled, stopPan]);

  const gesture = usePanGesture({
    testID: CONTINUOUS_PAN_GESTURE,
    enabled,
    maxPointers: 1,
    activeOffsetY: [-SCROLL_DRAG.STARTS_AT, SCROLL_DRAG.STARTS_AT],
    failOffsetX: [-SCROLL_DRAG.SIDEWAYS, SCROLL_DRAG.SIDEWAYS],
    onBegin: () => {
      cancelAnimation(offset);
      coasting.set(false);
      interacting.set(true);
    },
    onActivate: (e) => {
      origin.set(liveOffset.get() + e.translationY);
    },
    onUpdate: (e) => {
      offset.set(Math.max(0, Math.min(endOffset, origin.get() - e.translationY)));
    },
    onDeactivate: (e) => {
      if (e.canceled || offset.get() === null) return;
      coasting.set(true);
      offset.set(
        withDecay({ velocity: -e.velocityY, clamp: [0, endOffset] }, (finished) => {
          if (finished) {
            coasting.set(false);
            interacting.set(false);
          }
        })
      );
    },
    onFinalize: () => {
      if (!coasting.get()) interacting.set(false);
    },
  });
  return { gesture, stopPan };
};
