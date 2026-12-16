import type { ReactElement } from "react";
import { Platform } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import { usePageSwipe } from "@/components/quran/engine/usePageSwipe";
import { PlatformType } from "@/enums/app";

export const bodySwipeId = (page: number) => `engine-body-swipe-${page}`;

type AndroidBodySwipeProps = {
  page: number;
  onSwipe?: (pages: number) => void;
  zoomed: boolean;
  children: ReactElement;
};

// Stands in for qvp-android 0.11.0's own flick, which never fires: its page
// view returns false on the down, so it gets no move. Delete with that fix.
const AndroidBodySwipe = ({ page, onSwipe, zoomed, children }: AndroidBodySwipeProps) => {
  const android = Platform.OS === PlatformType.ANDROID;
  const swipe = usePageSwipe(bodySwipeId(page), android ? onSwipe : undefined, zoomed);
  if (!android) return children;
  return <GestureDetector gesture={swipe}>{children}</GestureDetector>;
};

export default AndroidBodySwipe;
