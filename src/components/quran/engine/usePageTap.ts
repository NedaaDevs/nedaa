import { useRef, useState } from "react";
import type { GestureResponderEvent } from "react-native";
import { useTapGesture } from "react-native-gesture-handler";

import {
  createTouchTap,
  TAP_MAX_MOVE_PT,
  TAP_MAX_MS,
  type PageTapPart,
} from "@/utils/readerGestures";

// One id per page and part: a pager mounts its neighbours too.
export const pageTapId = (page: number, part: PageTapPart) => `engine-page-tap-${part}-${page}`;

// A short, still touch of one finger, told on the lift: no wait for a double
// tap. The tap takes any number of fingers, so a second one voids it here.
export const usePageTap = (page: number, part: PageTapPart, onTap?: () => void) => {
  const fingers = useRef(0);
  return useTapGesture({
    testID: pageTapId(page, part),
    enabled: onTap !== undefined,
    maxDuration: TAP_MAX_MS,
    maxDistance: TAP_MAX_MOVE_PT,
    runOnJS: true,
    onTouchesDown: (e) => {
      fingers.current = Math.max(fingers.current, e.numberOfTouches);
    },
    onActivate: () => {
      if (fingers.current <= 1) onTap?.();
    },
    onFinalize: () => {
      fingers.current = 0;
    },
  });
};

// The body's tap, read from RN's raw touches: QvpKit's own recognizers beat
// any gesture handler over the engine view, but never RN's touch events.
export const usePageBodyTap = (onTap?: () => void) => {
  const [judge] = useState(createTouchTap);
  if (!onTap) return {};
  return {
    onTouchStart: ({ nativeEvent: e }: GestureResponderEvent) =>
      judge.down(e.pageX, e.pageY, e.touches.length, e.timestamp),
    onTouchMove: ({ nativeEvent: e }: GestureResponderEvent) => judge.move(e.pageX, e.pageY),
    onTouchEnd: ({ nativeEvent: e }: GestureResponderEvent) => {
      if (judge.up(e.pageX, e.pageY, e.touches.length, e.timestamp)) onTap();
    },
    onTouchCancel: judge.cancel,
  };
};
