import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";

import { useSheetLeaves } from "@/components/quran/engine/useSheetLeaves";
import { TouchScrolledContext } from "@/components/quran/engine/TouchScrolledContext";
import type { PageLine } from "@/components/quran/engine/useLargeTextReport";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenReader } from "@/hooks/useScreenReader";
import { followOffset, liftFlings, showsIn } from "@/utils/followScroll";

export const ENGINE_PAGE_SCROLLER = "engine-page-scroll";
export const ENGINE_PAGE_SCROLL_GESTURE = "engine-page-scroll-drag";

// A drag is the scroll's once it has gone this far up or down, and the page
// turn's once it goes further than SIDEWAYS sideways first. Together they take
// drags steeper than about 58 degrees from the horizontal: a straight or 45
// degree page turn and a tap that drifts 6 pt stay the engine view's, and a
// scroll starts before the engine's own drag (10 pt on iOS).
export const SCROLL_DRAG = { STARTS_AT: 8, SIDEWAYS: 5 } as const;

export const ScrollClaim = {
  WAIT: "wait",
  SCROLL: "scroll",
  LEAVE: "leave",
} as const;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- value + type share one name (const-as-const idiom)
export type ScrollClaim = (typeof ScrollClaim)[keyof typeof ScrollClaim];

// The gesture's own test of a finger's move from where it went down, in the
// order the native pan checks it: too far sideways fails it first.
export const scrollClaimFor = (dx: number, dy: number): ScrollClaim => {
  if (Math.abs(dx) > SCROLL_DRAG.SIDEWAYS) return ScrollClaim.LEAVE;
  if (Math.abs(dy) > SCROLL_DRAG.STARTS_AT) return ScrollClaim.SCROLL;
  return ScrollClaim.WAIT;
};

// A finger lifted slower than this, in points a second, leaves the page where it is.
const FLING_STARTS_AT = 50;

/** Where a page opens; `lands` is a jump, which wins over an earlier drag. */
export type PageOpening = { y: number; lands?: boolean };

type EnginePageScrollerProps = {
  // A zoomed page pans under the finger, so the scroll waits for it.
  locked?: boolean;
  // Room under the last page, so its foot comes to rest above the home indicator.
  footRoom?: number;
  // The recited line, in the page's own points; the page moves to keep it in view.
  followLine?: PageLine | null;
  // Null for the page's top.
  openAt?: PageOpening | null;
  children: ReactNode;
};

const heightTo = (set: (height: number) => void) => (e: LayoutChangeEvent) =>
  set(e.nativeEvent.layout.height);

// A plain scroll view, which a screen reader's own gestures reach.
const PlainPageScroller = ({
  locked = false,
  footRoom = 0,
  followLine = null,
  openAt = null,
  children,
}: EnginePageScrollerProps) => {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const dragging = useRef(false);
  // A drag holds the follow until the recited line shows again.
  const away = useRef(false);
  const [window, setWindow] = useState(0);
  const [content, setContent] = useState(0);
  const furthest = Math.max(0, content - window);
  const reduced = useReducedMotion();

  useSheetLeaves(() => {
    away.current = false;
    scroll.current?.scrollTo({ y: 0, animated: false });
  });

  useEffect(() => {
    if (openAt === null) return;
    if (away.current && !openAt.lands) return;
    away.current = false;
    scroll.current?.scrollTo({ y: openAt.y, animated: false });
  }, [openAt]);

  const settle = () => {
    if (followLine && showsIn(followLine, offset.current, window)) away.current = false;
  };
  useEffect(() => {
    if (!followLine || locked) return;
    if (showsIn(followLine, offset.current, window)) away.current = false;
    if (away.current || dragging.current) return;
    const to = followOffset({
      ...followLine,
      offset: offset.current,
      view: window,
      end: furthest,
    });
    if (to !== null) scroll.current?.scrollTo({ y: to, animated: !reduced });
  }, [followLine, locked, window, furthest, reduced]);

  const track = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  };
  return (
    <ScrollView
      ref={scroll}
      testID={ENGINE_PAGE_SCROLLER}
      style={styles.fill}
      contentContainerStyle={{ paddingBottom: footRoom }}
      scrollEnabled={!locked}
      scrollEventThrottle={16}
      onLayout={heightTo(setWindow)}
      onContentSizeChange={(_, height) => setContent(height)}
      onScroll={track}
      onScrollBeginDrag={() => {
        away.current = true;
        dragging.current = true;
      }}
      onScrollEndDrag={(e) => {
        track(e);
        dragging.current = false;
        if (!liftFlings(e)) settle();
      }}
      onMomentumScrollEnd={(e) => {
        track(e);
        settle();
      }}>
      {children}
    </ScrollView>
  );
};

// One vertical scroll for a page, or for both pages of a spread, taller than
// the screen. The engine view takes a finger drag before a scroll view above
// it can, so a drag moves the pages itself.
const DraggedPageScroller = ({
  locked = false,
  footRoom = 0,
  followLine = null,
  openAt = null,
  children,
}: EnginePageScrollerProps) => {
  const [window, setWindow] = useState(0);
  const [content, setContent] = useState(0);
  const furthest = Math.max(0, content - window);
  const y = useSharedValue(0);
  const from = useSharedValue(0);
  const dragging = useSharedValue(false);
  // Kept past the lift, as a long press may still be reading the page.
  const touchScrolled = useSharedValue(false);
  // A drag holds the follow until the recited line shows again.
  const away = useSharedValue(false);
  const flinging = useSharedValue(false);
  // The line last told, to look for again when the page comes to rest.
  const recited = useSharedValue<PageLine | null>(null);

  // Pages that leave the screen go back to their top.
  useSheetLeaves(() => {
    cancelAnimation(y);
    y.set(0);
    away.set(false);
  });

  // A pinch that zooms the page stops a fling under way, where it has got to.
  useEffect(() => {
    if (!locked) return;
    cancelAnimation(y);
    dragging.set(false);
    // A locked scroll hears no new touch to clear it.
    touchScrolled.set(false);
  }, [locked, y, dragging, touchScrolled]);

  useEffect(() => {
    if (openAt === null) return;
    const { y: to, lands = false } = openAt;
    scheduleOnUI(() => {
      if (away.get() && !lands) return;
      cancelAnimation(y);
      y.set(to);
      away.set(false);
    });
  }, [openAt, away, y]);
  useEffect(() => {
    recited.set(followLine);
  }, [followLine, recited]);
  useEffect(() => {
    if (!followLine || locked) return;
    const { top, bottom } = followLine;
    scheduleOnUI(() => {
      const offset = Math.min(y.get(), furthest);
      if (showsIn({ top, bottom }, offset, window)) away.set(false);
      if (away.get() || dragging.get()) return;
      const to = followOffset({ top, bottom, offset, view: window, end: furthest });
      if (to !== null) y.set(withTiming(to));
    });
  }, [followLine, locked, window, furthest, y, away, dragging]);

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.min(y.get(), furthest) }],
  }));

  const settle = () => {
    "worklet";
    const line = recited.get();
    if (line && showsIn(line, Math.min(y.get(), furthest), window)) away.set(false);
  };

  const drag = Gesture.Pan()
    .withTestId(ENGINE_PAGE_SCROLL_GESTURE)
    .enabled(!locked)
    .maxPointers(1)
    .activeOffsetY([-SCROLL_DRAG.STARTS_AT, SCROLL_DRAG.STARTS_AT])
    .failOffsetX([-SCROLL_DRAG.SIDEWAYS, SCROLL_DRAG.SIDEWAYS])
    // A finger that comes down stops a running fling, whatever it goes on to do.
    .onBegin(() => {
      cancelAnimation(y);
      touchScrolled.set(false);
    })
    // The pages move from where the scroll takes the drag, not from where the
    // finger went down, so they do not jump by the distance it waited for.
    .onStart((e) => {
      dragging.set(true);
      touchScrolled.set(true);
      away.set(true);
      from.set(Math.min(y.get(), furthest) + e.translationY);
    })
    .onUpdate((e) => {
      y.set(Math.min(furthest, Math.max(0, from.get() - e.translationY)));
    })
    // A drag taken over by a pinch or the engine ends without a fling.
    .onEnd((e, success) => {
      if (!success || Math.abs(e.velocityY) < FLING_STARTS_AT) return;
      flinging.set(true);
      y.set(
        withDecay({ velocity: -e.velocityY, clamp: [0, furthest] }, (finished) => {
          flinging.set(false);
          if (finished) settle();
        })
      );
    })
    .onFinalize(() => {
      dragging.set(false);
      if (!flinging.get()) settle();
    });

  return (
    <GestureDetector gesture={drag}>
      <View testID={ENGINE_PAGE_SCROLLER} style={styles.window} onLayout={heightTo(setWindow)}>
        <Animated.View style={[moved, { paddingBottom: footRoom }]} onLayout={heightTo(setContent)}>
          <TouchScrolledContext value={touchScrolled}>{children}</TouchScrolledContext>
        </Animated.View>
      </View>
    </GestureDetector>
  );
};

const EnginePageScroller = (props: EnginePageScrollerProps) =>
  useScreenReader() ? <PlainPageScroller {...props} /> : <DraggedPageScroller {...props} />;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  window: { flex: 1, overflow: "hidden" },
});

export default EnginePageScroller;
