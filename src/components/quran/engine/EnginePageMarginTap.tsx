import type { ReactNode } from "react";
import { View } from "react-native";
import { GestureDetector, useCompetingGestures } from "react-native-gesture-handler";

import { pageTapId, usePageTap } from "@/components/quran/engine/usePageTap";
import { usePageSwipe } from "@/components/quran/engine/usePageSwipe";
import { PAGE_TAP_PART, type PageTapHandler } from "@/utils/readerGestures";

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
  const swipe = usePageSwipe(marginSwipeId(page, part), onSwipe, zoomed);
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
