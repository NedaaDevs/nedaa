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
import { coastHandsOver, coastSpeed } from "@/components/quran/engine/coastHandOver";
import { CONTINUOUS_PAN_GESTURE } from "@/constants/QuranEngine";
import type { useAutoScroll } from "@/hooks/useAutoScroll";

type Scroll = Pick<
  ReturnType<typeof useAutoScroll<number>>,
  "animatedRef" | "glideTarget" | "interacting" | "liveOffset"
>;

// The vertical drag claims the touch before the engine page's pan on iOS.
// `glide` is the glide's speed in points a second while it plays, else null:
// a coast slowed to it hands the column back to the glide where it is.
export const useContinuousPan = (
  { animatedRef, glideTarget, interacting, liveOffset }: Scroll,
  endOffset: number,
  enabled: boolean,
  glide: number | null
) => {
  const origin = useSharedValue(0);
  const offset = useSharedValue<number | null>(null);
  const coasting = useSharedValue(false);
  const touchScrolled = useSharedValue(false);
  const glideSpeed = useSharedValue(glide);
  // The coast's last frame, to measure its speed.
  const lastFrame = useSharedValue({ at: 0, offset: 0 });

  useEffect(() => {
    glideSpeed.set(glide);
  }, [glide, glideSpeed]);

  // Ends the coast and gives the glide the offset it stopped at.
  const handOver = () => {
    "worklet";
    cancelAnimation(offset);
    const at = offset.get();
    if (at !== null) glideTarget.set(at);
    offset.set(null);
    coasting.set(false);
    interacting.set(false);
  };

  useAnimatedReaction(
    () => offset.get(),
    (next) => {
      if (next === null) return;
      glideTarget.set(next);
      scrollTo(animatedRef, 0, next, false);
      if (!coasting.get()) return;
      const last = lastFrame.get();
      // The decay's first step does not move the column; measured, it would
      // read as a stop and drop the flick.
      if (next === last.offset) return;
      const now = Date.now();
      lastFrame.set({ at: now, offset: next });
      if (
        now > last.at &&
        coastHandsOver(coastSpeed(next - last.offset, now - last.at), glideSpeed.get())
      )
        handOver();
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
      touchScrolled.set(true);
      origin.set(liveOffset.get() + e.translationY);
    },
    onUpdate: (e) => {
      offset.set(Math.max(0, Math.min(endOffset, origin.get() - e.translationY)));
    },
    onDeactivate: (e) => {
      const from = offset.get();
      if (e.canceled || from === null) return;
      if (coastHandsOver(-e.velocityY, glideSpeed.get())) {
        handOver();
        return;
      }
      lastFrame.set({ at: Date.now(), offset: from });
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
      touchScrolled.set(false);
      if (!coasting.get()) interacting.set(false);
    },
  });
  return { gesture, stopPan, touchScrolled };
};
