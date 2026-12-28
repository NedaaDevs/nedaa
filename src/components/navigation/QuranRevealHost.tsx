import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { router, useSegments } from "expo-router";
import {
  Easing,
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { Disc } from "@/components/ui/disc";
import { useThemeColor } from "@/components/ui/theme-color";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { SHEET_CURVE } from "@/constants/Motion";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import {
  QURAN_REVEAL_ID,
  QURAN_REVEAL_MS,
  REVEAL,
  REVEAL_FOOT_OFFSET,
  REVEAL_FROM_RADIUS,
  type Reveal,
} from "@/constants/QuranReveal";
import {
  QuranRevealContext,
  type QuranReveal,
  type RevealPoint,
} from "@/contexts/QuranRevealContext";
import { OpeningTab } from "@/enums/app";
import { useReaderPage } from "@/hooks/useReaderPage";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useResolvedQuranTheme } from "@/hooks/useResolvedQuranTheme";
import { useEngineOn } from "@/services/quran-engine/engineSupport";
import { over } from "@/utils/colourContrast";

const CURVE = Easing.bezier(...SHEET_CURVE);

/** A fade moves nothing, so it plays under Reduce Motion too. */
const fade = (duration: number) => ({ duration, reduceMotion: ReduceMotion.Never });

/** The colour of the paper the reader opens on. */
const usePaper = (): string => {
  const engine = useEngineOn();
  const page = useReaderPage().theme;
  const classic = useResolvedQuranTheme();
  return QURAN_THEME_COLORS[engine ? page : classic].background;
};

const OPAQUE_HEX_LENGTH = "#RRGGBB".length;

/** The chosen tab's pill as it looks on the tab bar, with nothing showing through. */
const usePill = (): string => {
  const bar = useThemeColor("$surfaceFloat").slice(0, OPAQUE_HEX_LENGTH);
  return over(useThemeColor("$accentTint"), bar);
};

/**
 * The reader's paper over the tabs. It answers a press on the UI thread, so it
 * moves at once and stays smooth while the reader mounts under it.
 */
const QuranRevealHost = ({ children }: { children: ReactNode }) => {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const paper = usePaper();
  const pill = usePill();
  const segments: string[] = useSegments();
  const inReader = segments.includes(OpeningTab.QURAN);
  const route = segments.join("/");

  // A circle that covers the screen from any point on it, drawn once and
  // scaled, so growing it lays nothing out.
  const radius = Math.hypot(width, height);
  const from = useRef<RevealPoint>({ x: width / 2, y: height - REVEAL_FOOT_OFFSET });
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(0);
  const opacity = useSharedValue(0);

  // Null while the paper rests out of sight.
  const [going, setGoing] = useState<Reveal | null>(null);
  const [covered, setCovered] = useState(false);
  const [drawn, setDrawn] = useState(false);

  const place = () => {
    x.set(from.current.x - radius);
    y.set(from.current.y - radius);
  };
  const small = REVEAL_FROM_RADIUS / radius;
  const onCovered = (finished?: boolean) => {
    "worklet";
    if (finished) scheduleOnRN(setCovered, true);
  };
  const cover = () => {
    setCovered(false);
    place();
  };

  const open = (point?: RevealPoint) => {
    if (inReader || going === REVEAL.OPEN) return;
    if (point) from.current = point;
    cover();
    setGoing(REVEAL.OPEN);
    if (reduced) {
      scale.set(1);
      opacity.set(withTiming(1, fade(QURAN_REVEAL_MS.LIFT), onCovered));
    } else {
      opacity.set(1);
      scale.set(small);
      scale.set(withTiming(1, { duration: QURAN_REVEAL_MS.GROW, easing: CURVE }, onCovered));
    }
    // A frame later, so the paper is moving before the reader mounts.
    requestAnimationFrame(() => router.navigate(BACK_DESTINATION.QURAN.href));
  };

  // Back works while the reader is still opening: the paper covers it again.
  const close = () => {
    if (!inReader || going === REVEAL.CLOSE) return;
    cover();
    setGoing(REVEAL.CLOSE);
    scale.set(1);
    opacity.set(withTiming(1, fade(QURAN_REVEAL_MS.COVER), onCovered));
  };

  const rest = (finished?: boolean) => {
    "worklet";
    if (finished) scheduleOnRN(setGoing, null);
  };
  const lift = () => opacity.set(withTiming(0, fade(QURAN_REVEAL_MS.LIFT), rest));

  // Open: once the paper covers and the page under it is drawn, it lifts.
  const ready = going === REVEAL.OPEN && covered && inReader;
  const onReady = useEffectEvent(lift);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(onReady, drawn ? 0 : QURAN_REVEAL_MS.PAGE_WAIT);
    return () => clearTimeout(timer);
  }, [ready, drawn]);

  // Another screen came in front before the opening ended: the paper lifts off
  // it, and the Quran tab answers again.
  const onRoute = useEffectEvent(() => {
    if (going === REVEAL.OPEN && !inReader) lift();
  });
  useEffect(() => onRoute(), [route]);

  // Close: once the paper covers the page, Home comes under it.
  const leaves = going === REVEAL.CLOSE && covered && inReader;
  useEffect(() => {
    if (leaves) router.navigate(BACK_DESTINATION.HOME.href);
  }, [leaves]);
  const left = going === REVEAL.CLOSE && covered && !inReader;
  const onLeft = useEffectEvent(() => {
    if (reduced) {
      lift();
      return;
    }
    scale.set(
      withTiming(small, { duration: QURAN_REVEAL_MS.SHRINK, easing: CURVE }, (finished) => {
        "worklet";
        // Cut short by a new opening, which needs the paper in sight.
        if (finished) opacity.set(0);
        rest(finished);
      })
    );
  });
  useEffect(() => {
    if (left) onLeft();
  }, [left]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    // It starts as the chosen tab's pill and turns to paper as it grows: dark
    // paper alone would open as a black hole in the app.
    backgroundColor: interpolateColor(scale.get(), [small, 1], [pill, paper]),
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));

  const reveal: QuranReveal = { open, close, drawn: () => setDrawn(true) };
  return (
    <QuranRevealContext value={reveal}>
      <View style={styles.fill}>
        {children}
        <View
          testID={QURAN_REVEAL_ID}
          style={[StyleSheet.absoluteFill, styles.over]}
          // The reader under it takes touches as soon as it is there.
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          <Disc radius={radius} style={style} />
        </View>
      </View>
    </QuranRevealContext>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Pinned LTR, so the paper's place counts from the left in every language.
  over: { direction: "ltr", overflow: "hidden", zIndex: 2 },
});

export default QuranRevealHost;
