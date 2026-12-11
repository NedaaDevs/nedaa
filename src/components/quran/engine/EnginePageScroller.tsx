import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
} from "react-native-reanimated";

import { useScreenReader } from "@/hooks/useScreenReader";

export const ENGINE_PAGE_SCROLLER = "engine-page-scroll";
export const ENGINE_PAGE_SCROLL_GESTURE = "engine-page-scroll-drag";

// The drag starts the scroll before the engine view's own drag begins (10 pt),
// and a drag this far sideways is left to the page turn.
const SCROLL_STARTS_AT = 3;
const SIDEWAYS_GIVES_UP_AT = 8;
// A finger lifted slower than this, in points a second, leaves the page where it is.
const FLING_STARTS_AT = 50;

type EnginePageScrollerProps = {
  // The unit in hand; a unit that leaves the screen goes back to its top.
  current: boolean;
  // A zoomed page pans under the finger, so the scroll waits for it.
  locked?: boolean;
  children: ReactNode;
};

// One vertical scroll for a page, or for both pages of a spread, taller than
// the screen. The engine view takes a finger drag before a scroll view above
// it can, so a drag moves the pages itself; a screen reader scrolls a plain
// scroll view, which its own gestures reach.
const EnginePageScroller = ({ current, locked = false, children }: EnginePageScrollerProps) => {
  const screenReader = useScreenReader();
  const plain = useRef<ScrollViewInstance>(null);
  const [window, setWindow] = useState(0);
  const [content, setContent] = useState(0);
  const furthest = Math.max(0, content - window);
  const y = useSharedValue(0);
  const from = useSharedValue(0);

  useEffect(() => {
    if (current) return;
    cancelAnimation(y);
    y.set(0);
    plain.current?.scrollTo({ y: 0, animated: false });
  }, [current, y]);

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.min(y.get(), furthest) }],
  }));

  if (screenReader) {
    return (
      <ScrollView
        ref={plain}
        testID={ENGINE_PAGE_SCROLLER}
        style={styles.fill}
        scrollEnabled={!locked}>
        {children}
      </ScrollView>
    );
  }

  const drag = Gesture.Pan()
    .withTestId(ENGINE_PAGE_SCROLL_GESTURE)
    .enabled(!locked)
    .maxPointers(1)
    .activeOffsetY([-SCROLL_STARTS_AT, SCROLL_STARTS_AT])
    .failOffsetX([-SIDEWAYS_GIVES_UP_AT, SIDEWAYS_GIVES_UP_AT])
    .onStart(() => {
      cancelAnimation(y);
      from.set(Math.min(y.get(), furthest));
    })
    .onUpdate((e) => {
      y.set(Math.min(furthest, Math.max(0, from.get() - e.translationY)));
    })
    .onEnd((e) => {
      if (Math.abs(e.velocityY) < FLING_STARTS_AT) return;
      y.set(withDecay({ velocity: -e.velocityY, clamp: [0, furthest] }));
    });

  const measure = (set: (height: number) => void) => (e: LayoutChangeEvent) =>
    set(e.nativeEvent.layout.height);

  return (
    <GestureDetector gesture={drag}>
      <View testID={ENGINE_PAGE_SCROLLER} style={styles.window} onLayout={measure(setWindow)}>
        <Animated.View style={moved} onLayout={measure(setContent)}>
          {children}
        </Animated.View>
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  window: { flex: 1, overflow: "hidden" },
});

export default EnginePageScroller;
