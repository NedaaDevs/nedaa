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
  // What the column above has grown by since the drag began.
  const grown = useSharedValue(0);
  const dragging = useSharedValue(false);
  // Kept past the lift, as a long press may still be reading the page.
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
    if (at !== null) glideTarget.set(Math.max(0, at + grown.get()));
    offset.set(null);
    coasting.set(false);
    interacting.set(false);
  };

  useAnimatedReaction(
    () => {
      const at = offset.get();
      return at === null ? null : Math.max(0, at + grown.get());
    },
    (next) => {
      if (next === null) return;
      glideTarget.set(next);
      scrollTo(animatedRef, 0, next, false);
      if (!coasting.get()) return;
      const last = lastFrame.get();
      // The coast's own offset: what a page above grows by is not its speed.
      const at = offset.get();
      // The decay's first step does not move the column; measured, it would
      // read as a stop and drop the flick.
      if (at === null || at === last.offset) return;
      // The column's top, wherever the pages above have moved it to.
      if (at < last.offset && at + grown.get() <= 0) {
        handOver();
        return;
      }
      const now = Date.now();
      lastFrame.set({ at: now, offset: at });
      if (
        now > last.at &&
        coastHandsOver(coastSpeed(at - last.offset, now - last.at), glideSpeed.get())
      )
        handOver();
    }
  );

  // Keeps what is in view in place when a page above it takes another height.
  const shiftBy = useCallback(
    (delta: number) => {
      scheduleOnUI(() => {
        "worklet";
        if (dragging.get() || coasting.get()) {
          grown.set(grown.get() + delta);
          return;
        }
        const next = Math.max(0, liveOffset.get() + delta);
        glideTarget.set(next);
        liveOffset.set(next);
        scrollTo(animatedRef, 0, next, false);
      });
    },
    [animatedRef, coasting, dragging, glideTarget, grown, liveOffset]
  );

  const stopPan = useCallback(() => {
    scheduleOnUI(() => {
      "worklet";
      cancelAnimation(offset);
      offset.set(null);
      coasting.set(false);
      dragging.set(false);
      // A pan turned off hears no new touch to clear it.
      touchScrolled.set(false);
      interacting.set(false);
    });
  }, [coasting, dragging, interacting, offset, touchScrolled]);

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
      touchScrolled.set(false);
      interacting.set(true);
    },
    onActivate: (e) => {
      dragging.set(true);
      touchScrolled.set(true);
      // Null first: a coast's old offset without its growth would scroll back.
      offset.set(null);
      grown.set(0);
      offset.set(liveOffset.get());
      origin.set(liveOffset.get() + e.translationY);
    },
    onUpdate: (e) => {
      const by = grown.get();
      offset.set(Math.max(-by, Math.min(endOffset - by, origin.get() - e.translationY)));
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
        withDecay(
          // The reaction above ends a coast at the top, which can move on the way.
          { velocity: -e.velocityY, clamp: [-Infinity, endOffset - grown.get()] },
          (finished) => {
            if (finished) {
              coasting.set(false);
              interacting.set(false);
            }
          }
        )
      );
    },
    onFinalize: () => {
      dragging.set(false);
      if (!coasting.get()) interacting.set(false);
    },
  });
  return { gesture, stopPan, shiftBy, touchScrolled };
};
