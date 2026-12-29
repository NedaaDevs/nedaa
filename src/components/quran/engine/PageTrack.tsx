import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { PageTurnContext, SheetContext } from "@/components/quran/engine/PageTurnContext";
import { useTurnDrag } from "@/components/quran/engine/usePageSwipe";
import { SPRING } from "@/constants/Motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { PAGE_TURN_GAP, unitsBetween } from "@/utils/pageTurn";
import { mountedPages } from "@/utils/pagerWindow";

export const PAGE_TRACK_SWIPE_ID = "engine-track-swipe";

type SheetRender = (unit: number, current: boolean) => ReactNode;

type SlidingSheetProps = {
  unit: number;
  position: SharedValue<number>;
  step: number;
  current: boolean;
  render: SheetRender;
};

// The next unit waits on the left, as the mushaf reads right to left.
// Memoised, so a turn draws only the pages it changes. At rest the others stand
// off the screen, out of the finger's reach.
const SlidingSheet = memo(({ unit, position, step, current, render }: SlidingSheetProps) => {
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: (position.get() - unit) * step }],
  }));
  const sheet = useMemo(() => ({ unit, position }), [unit, position]);
  return (
    <SheetContext value={sheet}>
      <Animated.View
        style={[StyleSheet.absoluteFill, slide]}
        accessibilityElementsHidden={!current}
        importantForAccessibility={current ? "auto" : "no-hide-descendants"}>
        {render(unit, current)}
      </Animated.View>
    </SheetContext>
  );
});
SlidingSheet.displayName = "SlidingSheet";

type PageTrackProps = {
  /** The unit in hand: a page, or the spread where two pages face. */
  unit: number;
  total: number;
  /** The unit came by a jump, not a turn. */
  jumped: boolean;
  /** The reader's width. */
  width: number;
  /** A unit kept mounted beside the ones in the window. */
  extra: number;
  /** What shows between two sheets as they slide. */
  gapColor: string;
  /** A page is zoomed in, so drags pan it. */
  zoomed: boolean;
  /** Opens the unit a drag turned to. */
  onTurn: (unit: number) => void;
  children: SheetRender;
};

const Track = ({
  unit,
  total,
  width,
  extra,
  gapColor,
  zoomed,
  onTurn,
  children,
}: Omit<PageTrackProps, "jumped">) => {
  const reduced = useReducedMotion();
  const step = width + PAGE_TURN_GAP;
  const position = useSharedValue(unit);
  const target = useSharedValue(unit);
  const origin = useSharedValue(unit);
  // The unit the sheets last rested on: it stays mounted while it slides away,
  // and the page past the new one mounts only once the slide has ended.
  const [rested, setRested] = useState(unit);

  const settle = (to: number, velocity: number) => {
    "worklet";
    target.set(to);
    position.set(
      reduced ? to : withSpring(to, { ...SPRING.SETTLE, velocity, overshootClamping: true })
    );
  };

  // The unit the last turn went to, whichever side made it.
  const turnedTo = useRef(unit);
  useLayoutEffect(() => {
    if (turnedTo.current === unit) return;
    turnedTo.current = unit;
    target.set(unit);
    position.set(reduced ? unit : withSpring(unit, { ...SPRING.SETTLE, overshootClamping: true }));
  }, [unit, reduced, position, target]);
  const turnByDrag = (to: number, from: number) => {
    turnedTo.current = to;
    // A sheet caught mid-slide and sent on may still show two units back.
    setRested(from);
    onTurn(to);
  };

  useAnimatedReaction(
    () => (position.get() === target.get() ? target.get() : null),
    (now) => {
      if (now !== null) scheduleOnRN(setRested, now);
    }
  );

  const nearby = rested === unit ? mountedPages(unit, total) : unitsBetween(rested, unit);
  // Always in page order: a sheet that changes place among its siblings is
  // taken off the screen and put back, which drops the finger on it.
  const units = [...new Set([...nearby, extra])].sort((a, b) => a - b);
  const turn = {
    position,
    target,
    origin,
    step,
    total,
    settle,
    onGrab: setRested,
    onTurn: turnByDrag,
  };
  // Takes the flick that lands where the next page has yet to mount.
  const catchAll = useTurnDrag(PAGE_TRACK_SWIPE_ID, turn, undefined, !zoomed);
  return (
    <PageTurnContext value={turn}>
      <GestureDetector gesture={catchAll}>
        <View collapsable={false} style={[styles.track, { backgroundColor: gapColor }]}>
          {units.map((u) => (
            <SlidingSheet
              key={u}
              unit={u}
              position={position}
              step={step}
              current={u === unit}
              render={children}
            />
          ))}
        </View>
      </GestureDetector>
    </PageTurnContext>
  );
};

/**
 * The sheets side by side. A drag moves them with the finger; a turn made any
 * other way slides one sheet over, and a jump shows its page at once.
 */
const PageTrack = (props: PageTrackProps) => {
  const { unit, jumped } = props;
  const [track, setTrack] = useState({ unit, jumps: 0 });
  if (track.unit !== unit) {
    const atOnce = jumped || Math.abs(unit - track.unit) > 1;
    setTrack({ unit, jumps: track.jumps + (atOnce ? 1 : 0) });
  }
  // A jump starts a fresh track on its page, so nothing slides past.
  return <Track key={track.jumps} {...props} />;
};

const styles = StyleSheet.create({ track: { flex: 1, overflow: "hidden" } });

export default PageTrack;
