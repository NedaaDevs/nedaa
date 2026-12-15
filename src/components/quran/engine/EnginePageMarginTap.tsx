import type { ReactNode } from "react";
import { View } from "react-native";
import { GestureDetector, useCompetingGestures, usePanGesture } from "react-native-gesture-handler";

import { pageTapId, usePageTap } from "@/components/quran/engine/usePageTap";
import { swipePages } from "@/utils/engineSwipe";
import { PAGE_TAP_PART, TAP_MAX_MOVE_PT, type PageTapHandler } from "@/utils/readerGestures";

type MarginPart = typeof PAGE_TAP_PART.HEAD | typeof PAGE_TAP_PART.FOOT;

export const marginSwipeId = (page: number, part: MarginPart) =>
  `engine-margin-swipe-${part}-${page}`;

type EnginePageMarginTapProps = {
  page: number;
  part: MarginPart;
  onTap?: PageTapHandler;
  /** Turns by pages in reading order, on the engine's stated swipe rule. */
  onSwipe?: (pages: number) => void;
  /** A zoomed page keeps its drags for panning. */
  zoomed?: boolean;
  children: ReactNode;
};

// The page's head and number band, which the engine does not draw, take the
// same tap as the page, and a sideways drag there turns it.
const EnginePageMarginTap = ({
  page,
  part,
  onTap,
  onSwipe,
  zoomed = false,
  children,
}: EnginePageMarginTapProps) => {
  const { gesture: tap, touches } = usePageTap(page, part, onTap);
  const swipe = usePanGesture({
    testID: marginSwipeId(page, part),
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
  // A drag that activates cancels the tap.
  const gesture = useCompetingGestures(swipe, tap);
  return (
    <GestureDetector gesture={gesture}>
      <View testID={pageTapId(page, part)} accessible={false} focusable={false} {...touches}>
        {children}
      </View>
    </GestureDetector>
  );
};

export default EnginePageMarginTap;
