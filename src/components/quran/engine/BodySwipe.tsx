import type { ReactElement } from "react";
import { GestureDetector } from "react-native-gesture-handler";

import { usePageSwipe } from "@/components/quran/engine/usePageSwipe";

export const bodySwipeId = (page: number) => `engine-body-swipe-${page}`;

type BodySwipeProps = {
  page: number;
  onSwipe?: (pages: number) => void;
  zoomed: boolean;
  children: ReactElement;
};

// The engine's own flick only says a turn happened, so the page could not
// move with the finger.
const BodySwipe = ({ page, onSwipe, zoomed, children }: BodySwipeProps) => {
  const swipe = usePageSwipe(bodySwipeId(page), onSwipe, zoomed);
  return <GestureDetector gesture={swipe}>{children}</GestureDetector>;
};

export default BodySwipe;
