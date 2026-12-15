import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";

import { HidePillHeightContext } from "@/components/quran/engine/hide/pillHeight";
import { VStack } from "@/components/ui/vstack";
import { hidePillPlace } from "@/utils/hidePill";
import { measureInWindow } from "@/utils/measureInWindow";

export const HIDE_PILL_PART = {
  FRAME: "hide-pill-frame",
  ROW: "hide-pill-row",
  SURFACE: "hide-pill-surface",
} as const;

// A tap meant for a tray button as the bars drop lands on nothing this long.
export const HIDE_PILL_GUARD_MS = 300;

type Motion = ComponentProps<typeof Animated.View>["entering"];

type HidePillProps = {
  // The lowest ink of the pages in view, in window points; null unmeasured.
  inkBottom: number | null;
  entering?: Motion;
  exiting?: Motion;
  children: ReactNode;
};

type Frame = { y: number; height: number };

/** Hide ayahs' row while the bars hide: a solid pill under the text. */
const HidePill = ({ inkBottom, entering, exiting, children }: HidePillProps) => {
  const insets = useSafeAreaInsets();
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
  const insetHeight = Math.max(insets.bottom, getTokenValue("$inline", "space"));
  const place = frame
    ? hidePillPlace({
        inkBottom: inkBottom === null ? null : inkBottom - frame.y,
        insetTop: frame.height - insetHeight,
        insetHeight,
      })
    : null;
  const touch = getTokenValue("$target", "size");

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
          pointerEvents={armed ? "box-none" : "none"}
          style={[styles.row, { top: place.top, height: Math.max(touch, place.drawn) }]}>
          <VStack flex={1} paddingHorizontal="$screen" pointerEvents="box-none">
            <VStack flex={1} pointerEvents="box-none">
              <VStack
                testID={HIDE_PILL_PART.SURFACE}
                pointerEvents="none"
                position="absolute"
                top={0}
                left={0}
                right={0}
                height={place.drawn}
                borderRadius="$pill"
                borderWidth={StyleSheet.hairlineWidth}
                borderColor="$hairline"
                backgroundColor="$raised"
              />
              <HidePillHeightContext value={place.drawn}>{children}</HidePillHeightContext>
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
