import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { MotiView } from "moti";
import { ArrowDown, ArrowLeft, ArrowRight } from "lucide-react-native";
import { Line, Path, Polygon, Svg } from "react-native-svg";

import {
  KAABA_VIEWBOX_HEIGHT,
  KAABA_VIEWBOX_WIDTH,
  KaabaGlyph,
} from "@/components/compass/KaabaGlyph";
import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { sizeValuesOf } from "@/components/ui/text/sizing";
import { useThemeColor } from "@/components/ui/theme-color";
import { accentGlowShadow } from "@/constants/Elevation";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextSize } from "@/enums/app";
import { QiblaGuidanceKind, QiblaTurnSide } from "@/enums/compass";
import { TextScaleContext } from "@/hooks/useTextScale";
import { applyHeadingDeadband, unwrapHeading } from "@/utils/compass";
import { formatDegrees } from "@/utils/qiblaDegrees";
import { isQiblaBand, type QiblaGuidance } from "@/utils/qiblaGuidance";
import { polarPoint, QIBLA_DIAL_MAX_SIZE, wedgePath } from "@/utils/qiblaDialGeometry";

/** Test ids for the parts of the dial that carry meaning. */
export const COMPASS_DIAL_PART = {
  FACE: "dial-face",
  LETTER: "dial-letter",
  WEDGE: "qibla-wedge",
  BEARING: "qibla-bearing",
  MARKER: "kaaba-ring-marker",
  HERO: "kaaba-hero",
  ALIGNED_RING: "qibla-aligned-ring",
  NORTH: "dial-north-mark",
  ARROW_LEFT: "turn-arrow-left",
  ARROW_RIGHT: "turn-arrow-right",
  ARROW_AROUND: "turn-arrow-around",
} as const;

// The face is drawn in a 300-unit box and scaled to the dial's size.
const VIEWBOX = 300;
const CENTER = VIEWBOX / 2;
const TICK_OUTER = 136;
const TICK_LONG_INNER = 124;
const TICK_SHORT_INNER = 130;
const LETTER_RADIUS = 96;
const MARKER_RADIUS = 115;
const MARKER_WIDTH = 20;
const WEDGE_INNER = 62;
const INDEX = { top: 2, bottom: 30, width: 3 } as const;
const HERO_SIZE = 56;
const ALIGNED_RING_WIDTH = 3;
const DIMMED_OPACITY = 0.4;

// Critically damped: no overshoot, settles fast, absorbs sample-rate jitter.
const ROTATION_SPRING = { mass: 1, stiffness: 120, damping: 22 };
const ALIGNED_FADE_MS = 250;

// A tick every 5°, longer every 30°; north's place goes to its triangle.
const TICKS = Array.from({ length: 72 }, (_, index) => index * 5)
  .filter((bearing) => bearing !== 0)
  .map((bearing) => {
    const long = bearing % 30 === 0;
    const from = polarPoint(CENTER, long ? TICK_LONG_INNER : TICK_SHORT_INNER, bearing);
    const to = polarPoint(CENTER, TICK_OUTER, bearing);
    return { bearing, long, from, to };
  });

export const CARDINAL = { N: "N", E: "E", S: "S", W: "W" } as const;

export const CARDINALS = [
  { key: CARDINAL.N, bearing: 0 },
  { key: CARDINAL.E, bearing: 90 },
  { key: CARDINAL.S, bearing: 180 },
  { key: CARDINAL.W, bearing: 270 },
] as const;

/** Letter sizes in viewBox units, before the floor. */
export const LETTER_SIZE = { NORTH: 18, OTHER: 16 } as const;
/** The square each word is centred in, in viewBox units; it turns about its centre. */
const LETTER_BOX = 80;
/** The smallest a letter renders, in points: the smallest text token. */
const LETTER_FLOOR = sizeValuesOf("xs").fontSize;

const NORTH_TRIANGLE = `${CENTER},${CENTER - TICK_OUTER} ${CENTER - 7},${CENTER - TICK_LONG_INNER + 2} ${CENTER + 7},${CENTER - TICK_LONG_INNER + 2}`;

type CompassDialProps = {
  /** Diameter in points. */
  size: number;
  heading: number;
  qiblaDirection: number | null;
  /** What to do now; null when there is no Qibla to point at. */
  guidance: QiblaGuidance | null;
  /** Half the wedge's angle; null draws a dashed bearing and no wedge. */
  wedgeHalfWidth: number | null;
  reduceMotion: boolean;
  /** The whole dial reads as one image with this label. */
  accessibilityLabel: string;
  translateDirection: (key: string) => string;
  /** The heading's compass point, shown in the centre without a Qibla. */
  headingDirection: string;
  dimmed?: boolean;
};

/** A turning compass face with the Qibla drawn as a wedge of its real error. */
export const CompassDial = ({
  size,
  heading,
  qiblaDirection,
  guidance,
  wedgeHalfWidth,
  reduceMotion,
  accessibilityLabel,
  translateDirection,
  headingDirection,
  dimmed = false,
}: CompassDialProps) => {
  const fg = useThemeColor("$fg");
  const muted = useThemeColor("$muted");
  const accent = useThemeColor("$accent");
  const accentTint = useThemeColor("$accentTint");
  const accentRing = useThemeColor("$accentRing");
  const accentGlow = useThemeColor("$accentGlow");

  const rotation = useSharedValue(-heading);
  const displayedHeading = useRef(heading);
  const unwrappedHeading = useRef(heading);

  useEffect(() => {
    const next = applyHeadingDeadband(displayedHeading.current, heading);
    if (next === displayedHeading.current) return;
    displayedHeading.current = next;
    const nextUnwrapped = unwrapHeading(unwrappedHeading.current, next);
    unwrappedHeading.current = nextUnwrapped;
    rotation.set(reduceMotion ? -nextUnwrapped : withSpring(-nextUnwrapped, ROTATION_SPRING));
  }, [heading, reduceMotion, rotation]);

  const faceStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.get()}deg` }],
  }));
  // The same value turned back keeps the Kaaba upright as the face turns.
  const uprightStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-rotation.get()}deg` }],
  }));

  const scale = size / VIEWBOX;
  const inBand = isQiblaBand(guidance);
  const aligned = guidance?.kind === QiblaGuidanceKind.ALIGNED;
  const markerHeight = (MARKER_WIDTH * KAABA_VIEWBOX_HEIGHT) / KAABA_VIEWBOX_WIDTH;
  const marker = qiblaDirection === null ? null : polarPoint(CENTER, MARKER_RADIUS, qiblaDirection);
  const bearingFrom =
    qiblaDirection === null ? null : polarPoint(CENTER, WEDGE_INNER, qiblaDirection);
  const bearingTo = qiblaDirection === null ? null : polarPoint(CENTER, TICK_OUTER, qiblaDirection);
  const fade = reduceMotion
    ? {}
    : ({
        from: { opacity: 0 },
        animate: { opacity: 1 },
        transition: { type: "timing", duration: ALIGNED_FADE_MS },
      } as const);

  return (
    <Box
      width={size}
      height={size}
      opacity={dimmed ? DIMMED_OPACITY : 1}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}>
      <Card borderRadius="$pill" padding={0} width={size} height={size} />

      {aligned && (
        <MotiView
          testID={COMPASS_DIAL_PART.ALIGNED_RING}
          pointerEvents="none"
          {...fade}
          style={{
            position: "absolute",
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: ALIGNED_RING_WIDTH,
            borderColor: accentRing,
            boxShadow: accentGlowShadow(accentGlow),
          }}
        />
      )}

      <Box
        position="absolute"
        width={size}
        height={size}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Animated.View
          testID={COMPASS_DIAL_PART.FACE}
          style={[faceStyle, styles.face, { width: size, height: size }]}>
          <Svg width={size} height={size} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}>
            {qiblaDirection !== null && wedgeHalfWidth !== null && (
              <Path
                testID={COMPASS_DIAL_PART.WEDGE}
                d={wedgePath({
                  center: CENTER,
                  inner: WEDGE_INNER,
                  outer: TICK_OUTER,
                  bearing: qiblaDirection,
                  halfWidth: wedgeHalfWidth,
                })}
                fill={accentTint}
              />
            )}

            {TICKS.map((tick) => (
              <Line
                key={tick.bearing}
                x1={tick.from.x}
                y1={tick.from.y}
                x2={tick.to.x}
                y2={tick.to.y}
                stroke={muted}
                strokeWidth={tick.long ? 2 : 1}
                strokeLinecap="round"
              />
            ))}
            <Polygon testID={COMPASS_DIAL_PART.NORTH} points={NORTH_TRIANGLE} fill={fg} />

            {bearingFrom && bearingTo && (
              <Line
                testID={COMPASS_DIAL_PART.BEARING}
                x1={bearingFrom.x}
                y1={bearingFrom.y}
                x2={bearingTo.x}
                y2={bearingTo.y}
                stroke={accent}
                strokeWidth={2}
                strokeLinecap="round"
                strokeDasharray={wedgeHalfWidth === null ? "4 6" : undefined}
              />
            )}
          </Svg>

          {/* Each word keeps its place on the face and turns back to stay upright.
              The words belong to the drawing: they keep its scale, not the text size. */}
          <TextScaleContext value={TEXT_SIZE_MULTIPLIERS[TextSize.DEFAULT]}>
            {CARDINALS.map(({ key, bearing }) => {
              const at = polarPoint(CENTER, LETTER_RADIUS, bearing);
              const north = key === CARDINAL.N;
              return (
                <Animated.View
                  key={key}
                  testID={`${COMPASS_DIAL_PART.LETTER}-${key}`}
                  style={[
                    uprightStyle,
                    styles.letter,
                    {
                      left: (at.x - LETTER_BOX / 2) * scale,
                      top: (at.y - LETTER_BOX / 2) * scale,
                      width: LETTER_BOX * scale,
                      height: LETTER_BOX * scale,
                    },
                  ]}>
                  <Text
                    fontSize={Math.max(
                      (north ? LETTER_SIZE.NORTH : LETTER_SIZE.OTHER) * scale,
                      LETTER_FLOOR
                    )}
                    fontWeight={north ? "700" : "600"}
                    color="$fg"
                    numberOfLines={1}
                    glyph>
                    {translateDirection(`compass.directions.${key}`)}
                  </Text>
                </Animated.View>
              );
            })}
          </TextScaleContext>

          {marker && !inBand && (
            <Animated.View
              testID={COMPASS_DIAL_PART.MARKER}
              style={[
                uprightStyle,
                {
                  position: "absolute",
                  left: (marker.x - MARKER_WIDTH / 2) * scale,
                  top: (marker.y - markerHeight / 2) * scale,
                  width: MARKER_WIDTH * scale,
                  height: markerHeight * scale,
                },
              ]}>
              <KaabaGlyph size={MARKER_WIDTH * scale} />
            </Animated.View>
          )}
        </Animated.View>

        <Svg
          width={size}
          height={size}
          viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}
          style={{ position: "absolute" }}>
          <Line
            x1={CENTER}
            y1={INDEX.top}
            x2={CENTER}
            y2={INDEX.bottom}
            stroke={aligned ? accent : fg}
            strokeWidth={INDEX.width}
            strokeLinecap="round"
          />
        </Svg>

        <Box
          position="absolute"
          width={size}
          height={size}
          alignItems="center"
          justifyContent="center">
          {/* An overlay owns the centre while it shows. */}
          {!dimmed && (
            <DialCentre
              size={size}
              heading={heading}
              guidance={guidance}
              headingDirection={headingDirection}
              reduceMotion={reduceMotion}
            />
          )}
        </Box>
      </Box>
    </Box>
  );
};

type DialCentreProps = Pick<
  CompassDialProps,
  "size" | "heading" | "guidance" | "headingDirection" | "reduceMotion"
>;

// Arrows are physical: right is clockwise in every language, so none mirror.
const TURN_ARROW = {
  [QiblaTurnSide.LEFT]: { icon: ArrowLeft, testID: COMPASS_DIAL_PART.ARROW_LEFT },
  [QiblaTurnSide.RIGHT]: { icon: ArrowRight, testID: COMPASS_DIAL_PART.ARROW_RIGHT },
} as const;

/** The dial's one figure: the heading, or the degrees left to turn. */
const Figure = ({ value, large }: { value: number; large: boolean }) => (
  <Text
    size={large ? "figureLg" : "figure"}
    fontWeight="600"
    color="$fg"
    typography="display"
    numeric>
    {formatDegrees(value)}
  </Text>
);

/** The turn as arrow and degrees, the Kaaba in the band, else the heading. */
const DialCentre = ({
  size,
  heading,
  guidance,
  headingDirection,
  reduceMotion,
}: DialCentreProps) => {
  // Against the largest dial a phone's layout draws.
  const grown = Math.max(1, size / QIBLA_DIAL_MAX_SIZE.EXPANDED);
  const large = grown > 1;

  if (guidance === null) {
    return (
      <Box alignItems="center">
        <Figure value={Math.round(heading) % 360} large={large} />
        <Text size="helper" color="$muted">
          {headingDirection}
        </Text>
      </Box>
    );
  }

  if (isQiblaBand(guidance)) {
    return (
      <MotiView
        testID={COMPASS_DIAL_PART.HERO}
        {...(reduceMotion
          ? {}
          : {
              from: { scale: 0.6, opacity: 0 },
              animate: { scale: 1, opacity: 1 },
              transition: { type: "spring", stiffness: 220, damping: 18 },
            })}>
        <KaabaGlyph size={HERO_SIZE * grown} />
      </MotiView>
    );
  }

  const arrow =
    guidance.kind === QiblaGuidanceKind.TURN
      ? TURN_ARROW[guidance.side]
      : { icon: ArrowDown, testID: COMPASS_DIAL_PART.ARROW_AROUND };

  return (
    <Box alignItems="center">
      <Box testID={arrow.testID}>
        <Icon as={arrow.icon} size={large ? "3xl" : "xl"} color="$fg" />
      </Box>
      <Figure value={guidance.degrees} large={large} />
    </Box>
  );
};

const styles = StyleSheet.create({
  // A compass never mirrors; RTL would read each `left` as `start`.
  face: { direction: "ltr" },
  letter: { position: "absolute", alignItems: "center", justifyContent: "center" },
});
