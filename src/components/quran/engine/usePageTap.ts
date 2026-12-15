import { useRef, useState } from "react";
import type { GestureResponderEvent } from "react-native";
import { useTapGesture } from "react-native-gesture-handler";

import {
  createTouchTap,
  TAP_MAX_MOVE_PT,
  TAP_MAX_MS,
  type PageTapHandler,
  type PageTapPart,
} from "@/utils/readerGestures";

// One id per page and part: a pager mounts its neighbours too.
export const pageTapId = (page: number, part: PageTapPart) => `engine-page-tap-${part}-${page}`;

// A short, still touch of one finger, told on the lift: no wait for a double
// tap. The tap takes any number of fingers, so a second one voids it here.
// RNGH's events carry no stamps, so RN's touches on the view bring them; the
// tap is told once both the gesture and the lift are in, in either order.
export const usePageTap = (page: number, part: PageTapPart, onTap?: PageTapHandler) => {
  const fingers = useRef(0);
  const stamps = useRef<{ downAt?: number; upAt?: number }>({});
  const waiting = useRef(false);
  const tell = () => {
    waiting.current = false;
    const { downAt, upAt } = stamps.current;
    stamps.current = {};
    onTap?.(downAt !== undefined && upAt !== undefined ? { downAt, upAt } : undefined);
  };
  // RN counts every finger on the screen, so another one held elsewhere
  // does not stop this lift; the gesture voids a second finger here.
  const lift = ({ nativeEvent: e }: GestureResponderEvent) => {
    if (stamps.current.downAt === undefined) return;
    stamps.current.upAt = e.timestamp;
    if (waiting.current) tell();
  };
  const gesture = useTapGesture({
    testID: pageTapId(page, part),
    enabled: onTap !== undefined,
    maxDuration: TAP_MAX_MS,
    maxDistance: TAP_MAX_MOVE_PT,
    runOnJS: true,
    onTouchesDown: (e) => {
      fingers.current = Math.max(fingers.current, e.numberOfTouches);
    },
    onActivate: () => {
      if (fingers.current > 1) return;
      // A touch RN saw go down waits for its lift's stamp.
      const { downAt, upAt } = stamps.current;
      if (downAt !== undefined && upAt === undefined) waiting.current = true;
      else tell();
    },
    onFinalize: () => {
      fingers.current = 0;
      // A touch that ends untold leaves no stamps for the next one.
      if (!waiting.current) stamps.current = {};
    },
  });
  const touches = {
    // A start with another finger down brings no stamps, so the tap goes
    // by the bars' arrival; no earlier touch's stamps are left over.
    onTouchStart: ({ nativeEvent: e }: GestureResponderEvent) => {
      waiting.current = false;
      stamps.current = e.touches.length > 1 ? {} : { downAt: e.timestamp };
    },
    onTouchEnd: lift,
    onTouchCancel: lift,
  };
  return { gesture, touches };
};

// The body's tap, read from RN's raw touches: QvpKit's own recognizers beat
// any gesture handler over the engine view, but never RN's touch events.
// The tap carries its touch's stamps; `downAt` reads the last first finger's.
export const usePageBodyTap = (onTap?: PageTapHandler) => {
  const [judge] = useState(createTouchTap);
  const downAt = useRef<number | undefined>(undefined);
  const lastDownAt = () => downAt.current;
  if (!onTap) return { touches: {}, lastDownAt };
  return {
    lastDownAt,
    touches: {
      onTouchStart: ({ nativeEvent: e }: GestureResponderEvent) => {
        if (e.touches.length <= 1) downAt.current = e.timestamp;
        judge.down(e.pageX, e.pageY, e.touches.length, e.timestamp);
      },
      onTouchMove: ({ nativeEvent: e }: GestureResponderEvent) => judge.move(e.pageX, e.pageY),
      onTouchEnd: ({ nativeEvent: e }: GestureResponderEvent) => {
        if (judge.up(e.pageX, e.pageY, e.touches.length, e.timestamp))
          onTap({ downAt: downAt.current ?? 0, upAt: e.timestamp });
      },
      onTouchCancel: judge.cancel,
    },
  };
};
