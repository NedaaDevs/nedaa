import type { ReactNode } from "react";
import { View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import { pageTapId, usePageTap } from "@/components/quran/engine/usePageTap";
import { PAGE_TAP_PART } from "@/utils/readerGestures";

type MarginPart = typeof PAGE_TAP_PART.HEAD | typeof PAGE_TAP_PART.FOOT;

type EnginePageMarginTapProps = {
  page: number;
  part: MarginPart;
  onTap?: () => void;
  children: ReactNode;
};

// The page's head and number band, which the engine does not draw, take the
// same tap as the page. The page view speaks for the page.
const EnginePageMarginTap = ({ page, part, onTap, children }: EnginePageMarginTapProps) => {
  const tap = usePageTap(page, part, onTap);
  return (
    <GestureDetector gesture={tap}>
      <View testID={pageTapId(page, part)} accessible={false} focusable={false}>
        {children}
      </View>
    </GestureDetector>
  );
};

export default EnginePageMarginTap;
