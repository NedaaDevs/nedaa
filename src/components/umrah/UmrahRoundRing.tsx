import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { useThemeColor } from "@/components/ui/theme-color";
import { Text } from "@/components/ui/text";
import type { TextSize } from "@/components/ui/text/sizing";
import { VStack } from "@/components/ui/vstack";
import { UMRAH_LAPS } from "@/constants/UmrahGuide";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTextScale } from "@/hooks/useTextScale";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The drawn ring, in viewBox units: centre, radius, gap between arcs. */
const VIEW = 260;
const CENTRE = VIEW / 2;
const RADIUS = 104;
const GAP_DEG = 5;
const SEGMENT_DEG = 360 / UMRAH_LAPS;
const STROKE = 16;
/** The inner arrow that shows which way the rounds run. */
const CUE = { RADIUS: 80, FROM: -16, TO: -58, HEAD: 6 } as const;
const TICK = `M${CENTRE} 10V42`;
/** On screen at the default text size, and how long an arc takes to darken. */
export const RING_SIZE = 188;
/** The words in the ring, by the least ring size that takes them at the base text size. */
const RING_WORDS: readonly { from: number; figure: TextSize; label: TextSize }[] = [
  { from: 320, figure: "displayLg", label: "2xl" },
  { from: 240, figure: "displayMd", label: "lg" },
  { from: 0, figure: "display", label: "label" },
];

/** The screen edge each side keeps clear of a ring grown with the text. */
const RING_GUTTER = 20;
export const ARC_FADE_MS = 240;

const fixed = (n: number) => n.toFixed(2);

/** A point at `deg` clockwise from the top, `r` from the centre. */
const at = (deg: number, r: number) => {
  const rad = (deg * Math.PI) / 180;
  return { x: CENTRE + r * Math.sin(rad), y: CENTRE - r * Math.cos(rad) };
};

/** Round `i`'s arc, counter-clockwise from the start line at the top. */
const arcPath = (i: number) => {
  const from = at(-(i * SEGMENT_DEG) - GAP_DEG / 2, RADIUS);
  const to = at(-((i + 1) * SEGMENT_DEG) + GAP_DEG / 2, RADIUS);
  return `M${fixed(from.x)} ${fixed(from.y)} A${RADIUS} ${RADIUS} 0 0 0 ${fixed(to.x)} ${fixed(to.y)}`;
};

const ARCS = Array.from({ length: UMRAH_LAPS }, (_, i) => arcPath(i));

/** The inner arrow, ending in a head that points the way of the walk. */
const cuePaths = () => {
  const from = at(CUE.FROM, CUE.RADIUS);
  const to = at(CUE.TO, CUE.RADIUS);
  // Counter-clockwise, the way on is the tangent turned back.
  const rad = (CUE.TO * Math.PI) / 180;
  const way = { x: -Math.cos(rad), y: -Math.sin(rad) };
  const tip = { x: to.x + way.x * CUE.HEAD, y: to.y + way.y * CUE.HEAD };
  const side = { x: -way.y * CUE.HEAD * 0.8, y: way.x * CUE.HEAD * 0.8 };
  return {
    arc: `M${fixed(from.x)} ${fixed(from.y)} A${CUE.RADIUS} ${CUE.RADIUS} 0 0 0 ${fixed(to.x)} ${fixed(to.y)}`,
    head: `M${fixed(tip.x)} ${fixed(tip.y)} L${fixed(to.x + side.x)} ${fixed(to.y + side.y)} L${fixed(to.x - side.x)} ${fixed(to.y - side.y)} Z`,
  };
};

const CUE_PATHS = cuePaths();

type Props = {
  counted: number;
  /** The round under way and the total, in the reader's digits. */
  numberText: string;
  totalText: string;
  label: string;
  /** Its size where the screen sets one; otherwise it grows with the text. */
  size?: number;
};

/** Seven arcs round the Kaaba; it never mirrors, as the walk never does. */
export const UmrahRoundRing = ({ counted, numberText, totalText, label, size: given }: Props) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const done = useThemeColor("$fg");
  const current = useThemeColor("$accent");
  const todo = useThemeColor("$track");
  const soft = useThemeColor("$muted");
  const full = counted >= UMRAH_LAPS;
  // The centre text grows with the text size; the ring grows to hold it.
  const { width: screenWidth } = useWindowDimensions();
  const textScale = useTextScale();
  const grown = RING_SIZE * Math.max(1, textScale);
  const size = given ?? Math.min(grown, screenWidth - 2 * RING_GUTTER);
  const words =
    RING_WORDS.find(({ from }) => given !== undefined && given >= from * textScale) ??
    RING_WORDS[RING_WORDS.length - 1];

  // The just-counted arc keeps the current colour on top, fading to done.
  const settled = useSharedValue(1);
  const before = useRef(counted);
  useLayoutEffect(() => {
    const grew = counted > before.current;
    before.current = counted;
    if (!grew || reduceMotion) return;
    settled.set(0);
    settled.set(withTiming(1, { duration: ARC_FADE_MS, easing: Easing.out(Easing.cubic) }));
  }, [counted, reduceMotion, settled]);
  const fading = useAnimatedProps(() => ({ opacity: 1 - settled.get() }));

  const colourOf = (i: number) => {
    if (i < counted) return done;
    return i === counted ? current : todo;
  };

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: size, height: size, alignSelf: "center" }}>
      <Svg
        testID="umrah-ring-drawing"
        width="100%"
        height="100%"
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        style={{ direction: "ltr" }}>
        {ARCS.map((d, i) => (
          <Path
            key={d}
            testID={`umrah-ring-arc-${i}`}
            d={d}
            fill="none"
            stroke={colourOf(i)}
            strokeWidth={STROKE}
          />
        ))}
        {counted > 0 ? (
          <AnimatedPath
            d={ARCS[counted - 1]}
            fill="none"
            stroke={current}
            strokeWidth={STROKE}
            animatedProps={fading}
          />
        ) : null}
        <Path d={TICK} stroke={done} strokeWidth={3} strokeLinecap="round" />
        <Path d={CUE_PATHS.arc} fill="none" stroke={soft} strokeWidth={2} strokeLinecap="round" />
        <Path d={CUE_PATHS.head} fill={soft} />
      </Svg>
      <VStack
        position="absolute"
        top={0}
        bottom={0}
        start={0}
        end={0}
        alignItems="center"
        justifyContent="center"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden>
        <Text size={words.label} fontWeight="600" color="$mutedSky">
          {t(full ? "umrah.count.ringDone" : "umrah.count.round")}
        </Text>
        <Text size={words.figure} fontWeight="600" color="$fg" numeric>
          {numberText}
        </Text>
        <Text size={words.label} fontWeight="600" color="$mutedSky">
          {t("umrah.count.of", { total: totalText })}
        </Text>
      </VStack>
    </View>
  );
};
