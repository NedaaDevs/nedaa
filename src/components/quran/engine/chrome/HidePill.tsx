import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HidePillBoxContext } from "@/components/quran/engine/hide/pillHeight";
import PageNumber from "@/components/quran/PageNumber";
import { HStack } from "@/components/ui/hstack";
import { sizeValue, spaceValue } from "@/components/ui/media";
import { VStack } from "@/components/ui/vstack";
import { useRTL } from "@/contexts/RTLContext";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import { enginePlaqueBand } from "@/utils/enginePageBox";
import { hidePillFoot, hidePillPlace } from "@/utils/hidePill";
import { measureInWindow } from "@/utils/measureInWindow";

export const HIDE_PILL_PART = {
  FRAME: "hide-pill-frame",
  ROW: "hide-pill-row",
  SURFACE: "hide-pill-surface",
  NUMBER: "hide-pill-number",
} as const;

// A tap meant for a tray button as the bars drop lands on nothing this long.
export const HIDE_PILL_GUARD_MS = 300;

type Motion = ComponentProps<typeof Animated.View>["entering"];

// The pages in view, in reading order, and how their numbers are drawn.
type Numbers = { pages: readonly number[]; version: MushafVersion; quranTheme: QuranThemeType };

type HidePillProps = {
  // The lowest ink of the pages in view, in window points; null unmeasured.
  inkBottom: number | null;
  // A page in view scrolls above the strip kept for the row.
  scrolls?: boolean;
  numbers?: Numbers;
  // Hears how far the row's touch box rises from the frame's foot; null gone.
  onLift?: (lift: number | null) => void;
  entering?: Motion;
  exiting?: Motion;
  children: ReactNode;
};

type Frame = { y: number; height: number };

/** Hide ayahs' row while the bars hide: a solid pill under the text. */
const HidePill = ({
  inkBottom,
  scrolls = false,
  numbers,
  onLift,
  entering,
  exiting,
  children,
}: HidePillProps) => {
  const insets = useSafeAreaInsets();
  const { isRTL } = useRTL();
  const frameRef = useRef<ViewInstance>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setArmed(true), HIDE_PILL_GUARD_MS);
    return () => clearTimeout(timer);
  }, []);

  const measure = () => {
    void measureInWindow(frameRef.current).then((box) => {
      if (box) setFrame({ y: box.y, height: box.height });
    });
  };

  // A phone without a home bar still keeps the row off the screen's edge.
  const edge = spaceValue("$inline");
  // The page's number stands above the plaque's band, and the row covers it.
  const insetHeight = Math.max(insets.bottom + enginePlaqueBand(), edge);
  const touch = sizeValue("$target");
  const place = frame
    ? hidePillPlace(
        {
          inkBottom: inkBottom === null ? null : inkBottom - frame.y,
          insetTop: frame.height - insetHeight,
          insetHeight,
          foot: hidePillFoot(insets.bottom, edge),
          scrolls,
        },
        touch
      )
    : null;
  const lift = frame && place ? frame.height - place.touchTop : null;
  const box = place
    ? { drawn: place.drawn, above: place.top - place.touchTop, height: place.touchHeight }
    : null;

  useEffect(() => {
    onLift?.(lift);
  }, [onLift, lift]);
  useEffect(() => () => onLift?.(null), [onLift]);

  // On a spread each number keeps its page's side, the earlier page right.
  const number = (page: number | undefined) =>
    numbers && page !== undefined && place ? (
      <VStack
        testID={`${HIDE_PILL_PART.NUMBER}-${page}`}
        marginTop={place.top - place.touchTop}
        height={place.drawn}
        justifyContent="center"
        flexShrink={0}
        paddingHorizontal="$tight"
        pointerEvents="none">
        <PageNumber page={page} quranTheme={numbers.quranTheme} version={numbers.version} bare />
      </VStack>
    ) : null;
  const [first, second] = numbers?.pages ?? [];
  const start = second === undefined ? undefined : isRTL ? first : second;
  const end = second === undefined ? first : isRTL ? second : first;

  return (
    <View
      ref={frameRef}
      testID={HIDE_PILL_PART.FRAME}
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={measure}>
      {place ? (
        <Animated.View
          testID={HIDE_PILL_PART.ROW}
          entering={entering}
          exiting={exiting}
          // While guarded the row takes a touch itself, so it never reaches
          // the page beneath, where a tap shows a word.
          pointerEvents={armed ? "box-none" : "box-only"}
          style={[styles.row, { top: place.touchTop, height: place.touchHeight }]}>
          <VStack flex={1} paddingHorizontal="$screen" pointerEvents="box-none">
            <VStack flex={1} pointerEvents="box-none">
              <VStack
                testID={HIDE_PILL_PART.SURFACE}
                pointerEvents="none"
                position="absolute"
                top={place.top - place.touchTop}
                left={0}
                right={0}
                height={place.drawn}
                borderRadius="$pill"
                borderWidth={StyleSheet.hairlineWidth}
                borderColor="$hairline"
                backgroundColor="$raised"
              />
              <HStack alignItems="flex-start" pointerEvents="box-none">
                {number(start)}
                <VStack flex={1} minWidth={0} pointerEvents="box-none">
                  <HidePillBoxContext value={box}>{children}</HidePillBoxContext>
                </VStack>
                {number(end)}
              </HStack>
            </VStack>
          </VStack>
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { position: "absolute", left: 0, right: 0 },
});

export default HidePill;
