import { useEffect, useMemo, type Ref } from "react";
import type { ScrollViewInstance, ScrollViewProps } from "react-native";
import { useIsFocused } from "expo-router";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedScrollHandler,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type ScrollHandler,
  type SharedValue,
} from "react-native-reanimated";

import { SHEET_MOTION } from "@/constants/Motion";
import { TAB_BAR_COLLAPSE } from "@/constants/TabBar";
import { useTabBarScroll, type TabBarScroll } from "@/contexts/TabBarScrollContext";
import {
  BAR_COMMAND,
  SCROLL_EVENT,
  START_TRACK,
  stepTabBarScroll,
  type BarCommand,
  type ScrollEventType,
  type ScrollTrack,
} from "@/utils/tabBarScroll";

/** The fold's values, made once by the tabs and shared with their screens. */
export const useTabBarScrollValues = (): TabBarScroll => {
  const progress = useSharedValue(0);
  const collapsed = useSharedValue(false);
  const restUntil = useSharedValue(0);
  const enabled = useSharedValue(false);
  const reduced = useSharedValue(false);
  // One object for the tabs' lifetime, so the context never re-renders them.
  return useMemo(
    () => ({ progress, collapsed, restUntil, enabled, reduced, ScrollView: TabBarScrollView }),
    [progress, collapsed, restUntil, enabled, reduced]
  );
};

const NEVER = ReduceMotion.Never;

/** The fold's shared values alone, so a worklet captures nothing else. */
export type FoldBoxes = Omit<TabBarScroll, "ScrollView">;

/**
 * Moves the fold to open (0) or closed (1) from where it is, after `delay`.
 * Returns how long a running move takes to end before the delay starts.
 */
const moveFold = (bar: FoldBoxes, to: number, delay: number): number => {
  "worklet";
  const reduced = bar.reduced.get();
  const spanOf = (target: number) => {
    "worklet";
    const motion = target === 1 ? TAB_BAR_COLLAPSE.CLOSE_MS : TAB_BAR_COLLAPSE.OPEN_MS;
    return reduced ? SHEET_MOTION.REDUCED_FADE_MS : motion;
  };
  // The span picks the reduced fade; the system setting would skip the delay.
  const move = (target: number, from: number) => {
    "worklet";
    const duration = spanOf(target) * Math.abs(target - from);
    return withTiming(target, { duration, easing: Easing.linear, reduceMotion: NEVER });
  };
  const now = bar.progress.get();
  if (delay === 0) {
    bar.progress.set(move(to, now));
    return 0;
  }
  // A close still running ends first, so the bar never rests half folded.
  const finish = move(1 - to, now);
  bar.progress.set(withSequence(finish, withDelay(delay, move(to, 1 - to), NEVER)));
  return spanOf(1 - to) * Math.abs(1 - to - now);
};

/** Carries out what a scroll event asks of the bar. */
export const applyBarCommand = (bar: FoldBoxes, command: BarCommand, now: number) => {
  "worklet";
  switch (command) {
    case BAR_COMMAND.COLLAPSE:
    case BAR_COMMAND.HOLD:
      bar.collapsed.set(true);
      bar.restUntil.set(0);
      moveFold(bar, 1, 0);
      return;
    case BAR_COMMAND.EXPAND:
      bar.collapsed.set(false);
      bar.restUntil.set(0);
      moveFold(bar, 0, 0);
      return;
    case BAR_COMMAND.REST: {
      bar.collapsed.set(false);
      // The open waits out a running close too, so the hold window spans both.
      const lead = moveFold(bar, 0, TAB_BAR_COLLAPSE.REST_MS);
      bar.restUntil.set(now + lead + TAB_BAR_COLLAPSE.REST_MS);
      return;
    }
  }
};

/** Opens the bar with its motion: a tap on the round button. */
export const openTabBar = (bar: FoldBoxes) => applyBarCommand(bar, BAR_COMMAND.EXPAND, 0);

/** Opens the bar at once: a tab change, a cover, the keyboard. */
export const resetTabBar = (bar: FoldBoxes) => {
  cancelAnimation(bar.progress);
  bar.progress.set(0);
  bar.collapsed.set(false);
  bar.restUntil.set(0);
};

/** The part of a scroll event the fold reads. */
export type FoldScroll = { offset: number; contentHeight: number; viewportHeight: number };

/** One list's own values: its track, and whether its screen has focus. */
export type FoldList = { track: SharedValue<ScrollTrack>; focused: SharedValue<boolean> };

/** Reads one scroll event into the list's track and the bar's fold. */
export const readScrollEvent = (
  bar: FoldBoxes,
  { track, focused }: FoldList,
  type: ScrollEventType,
  scroll: FoldScroll,
  now: number
) => {
  "worklet";
  // A tab in the background, or a fling left behind on one, leaves the bar alone.
  if (!bar.enabled.get() || !focused.get()) return;
  const next = stepTabBarScroll(
    track.get(),
    { type, ...scroll, now },
    { collapsed: bar.collapsed.get(), restUntil: bar.restUntil.get() }
  );
  track.set(next.track);
  applyBarCommand(bar, next.command, now);
};

/** The handler that folds the bar from a tab's list; undefined off the tabs. */
const useTabBarScrollHandler = () => {
  const bar = useTabBarScroll();
  const track = useSharedValue<ScrollTrack>(START_TRACK);
  const isFocused = useIsFocused();
  const focused = useSharedValue(isFocused);
  useEffect(() => {
    focused.set(isFocused);
  }, [focused, isFocused]);
  const list = { track, focused };

  const boxes: FoldBoxes | null = bar && {
    progress: bar.progress,
    collapsed: bar.collapsed,
    restUntil: bar.restUntil,
    enabled: bar.enabled,
    reduced: bar.reduced,
  };

  const read = (type: ScrollEventType, event: Parameters<ScrollHandler>[0]) => {
    "worklet";
    if (boxes === null) return;
    const scroll = {
      offset: event.contentOffset.y,
      contentHeight: event.contentSize.height,
      viewportHeight: event.layoutMeasurement.height,
    };
    readScrollEvent(boxes, list, type, scroll, Date.now());
  };

  const handler = useAnimatedScrollHandler({
    onBeginDrag: (event) => read(SCROLL_EVENT.BEGIN_DRAG, event),
    onScroll: (event) => read(SCROLL_EVENT.SCROLL, event),
    onEndDrag: (event) => read(SCROLL_EVENT.END_DRAG, event),
    onMomentumBegin: (event) => read(SCROLL_EVENT.MOMENTUM_BEGIN, event),
    onMomentumEnd: (event) => read(SCROLL_EVENT.MOMENTUM_END, event),
  });

  return bar === null ? undefined : handler;
};

type TabBarScrollViewProps = Omit<ScrollViewProps, "onScroll"> & {
  ref?: Ref<ScrollViewInstance>;
};

/** A tab's list: an animated scroll view whose scroll folds the bar. */
const TabBarScrollView = (props: TabBarScrollViewProps) => {
  const onScroll = useTabBarScrollHandler();
  // Every frame's offset, so the travel thresholds read a smooth path.
  const throttle = props.scrollEventThrottle ?? 16;
  return <Animated.ScrollView {...props} onScroll={onScroll} scrollEventThrottle={throttle} />;
};
