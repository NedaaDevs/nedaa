import { usePanGesture } from "react-native-gesture-handler";

import { swipePages } from "@/utils/engineSwipe";
import { TAP_MAX_MOVE_PT } from "@/utils/readerGestures";

// A sideways drag that turns by pages in reading order, on the engine's
// stated swipe rule; a zoomed page keeps its drags for panning.
export const usePageSwipe = (
  testID: string,
  onSwipe: ((pages: number) => void) | undefined,
  zoomed: boolean
) =>
  usePanGesture({
    testID,
    enabled: onSwipe !== undefined && !zoomed,
    // A second finger is a pinch, not a turn.
    maxPointers: 1,
    activeOffsetX: [-TAP_MAX_MOVE_PT, TAP_MAX_MOVE_PT],
    failOffsetY: [-TAP_MAX_MOVE_PT, TAP_MAX_MOVE_PT],
    runOnJS: true,
    // Only a drag that ends turns; a failed or cancelled one turns nothing.
    onDeactivate: (e) => {
      if (e.canceled) return;
      const pages = swipePages({ dx: e.translationX, dy: e.translationY, vx: e.velocityX });
      if (pages !== 0) onSwipe?.(pages);
    },
  });
