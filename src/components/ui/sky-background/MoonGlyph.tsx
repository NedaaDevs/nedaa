import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";

import { SKY_PART } from "@/components/ui/sky-background/parts";
import { useThemeColor } from "@/components/ui/theme-color";
import {
  MOON_DISC,
  MOON_DISC_BOX,
  MOON_DISC_PART,
  MOON_GLYPH_VARIANT,
} from "@/constants/MoonPhase";
import { MOON_GLYPH } from "@/constants/Sky";
import { litFraction, litsRight, moonPath, moonTilt } from "@/utils/moonPhase";

/** A turn about (cx, cy) as a six-number matrix, skipping the string parser. */
type Matrix = [number, number, number, number, number, number];

const turnAbout = (degrees: number, cx: number, cy: number): Matrix => {
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
};

type SkyProps = {
  /** The moon's centre on the sky, in points from the physical top left. */
  cx: number;
  cy: number;
  phase: number;
  isRTL: boolean;
  /** Draws the moon at this share of its sky size. */
  scale?: number;
};

/** `color` replaces the variant's ink, for a disc drawn on a mark. */
type DiscBase = { size: number; color?: string };
/** A sighting lights nothing, so only the phase disc takes a phase. */
type DiscProps =
  | (DiscBase & { variant: typeof MOON_GLYPH_VARIANT.DISC; phase: number })
  | (DiscBase & { variant: typeof MOON_GLYPH_VARIANT.SIGHTING; phase?: never });

/** The moon beside a date: an outline with its lit part as the sky shows it. */
const MoonDisc = (props: DiscProps) => {
  const { color, stroke, dash, testID } = MOON_DISC[props.variant];
  const phase = props.variant === MOON_GLYPH_VARIANT.DISC ? props.phase : undefined;
  const { size } = props;
  const { viewBox, centre, radius } = MOON_DISC_BOX;
  const ink = useThemeColor(props.color ?? color);
  return (
    <Svg testID={testID} width={size} height={size} viewBox={viewBox} accessible={false}>
      {phase !== undefined && (
        <Path
          testID={MOON_DISC_PART.LIT}
          // The sky's lit side, whatever the reading direction.
          d={moonPath(centre, centre, radius, phase, false)}
          fill={ink}
        />
      )}
      <Circle
        testID={MOON_DISC_PART.OUTLINE}
        cx={centre}
        cy={centre}
        r={radius}
        fill="none"
        stroke={ink}
        strokeWidth={stroke}
        strokeDasharray={dash}
      />
    </Svg>
  );
};

/** The sky's moon: a pale halo, faint body, silver face with seas, a rim. */
const SkyMoon = ({ cx: skyX, cy: skyY, phase, isRTL, scale = 1 }: SkyProps) => {
  const id = useId();
  const r = MOON_GLYPH.radius * scale;
  const { face, seas, sea, seaOpacity, rim, earthshine, halo, tiltDegrees } = MOON_GLYPH;
  // Drawn about a fixed centre and moved by a transform: its SVG never changes
  // while it crosses the sky, which Android would redraw late or not at all.
  const box = 2 * r * halo.reach;
  const [cx, cy] = [box / 2, box / 2];
  const lit = moonPath(cx, cy, r, phase, isRTL);
  const lightX = cx + (litsRight(phase, isRTL) ? 1 : -1) * r * 0.4;
  const haloOpacity = halo.dim + (halo.bright - halo.dim) * litFraction(phase);

  return (
    // Positions are physical, which RN would swap in RTL.
    <View style={styles.frame} pointerEvents="none">
      <View
        testID={SKY_PART.MOON}
        style={[
          styles.glyph,
          { width: box, height: box },
          { transform: [{ translateX: skyX - cx }, { translateY: skyY - cy }] },
        ]}>
        <Svg width={box} height={box}>
          <Defs>
            <RadialGradient
              id={`${id}halo`}
              gradientUnits="userSpaceOnUse"
              cx={cx}
              cy={cy}
              r={r * halo.reach}>
              <Stop offset={0.3} stopColor={halo.colour.hex} stopOpacity={1} />
              <Stop offset={1} stopColor={halo.colour.hex} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient
              id={`${id}face`}
              gradientUnits="userSpaceOnUse"
              cx={lightX}
              cy={cy - r * 0.2}
              r={r * 1.7}>
              <Stop offset={0} stopColor={face.light.hex} />
              <Stop offset={1} stopColor={face.edge.hex} />
            </RadialGradient>
            <ClipPath id={`${id}lit`}>
              <Path d={lit} />
            </ClipPath>
          </Defs>
          <Circle
            testID={SKY_PART.MOON_HALO}
            cx={cx}
            cy={cy}
            r={r * halo.reach}
            fill={`url(#${id}halo)`}
            opacity={haloOpacity}
          />
          <G
            testID={SKY_PART.MOON_FACE}
            transform={turnAbout(moonTilt(phase, isRTL, tiltDegrees), cx, cy)}>
            <Circle
              testID={SKY_PART.MOON_BODY}
              cx={cx}
              cy={cy}
              r={r}
              fill={face.edge.hex}
              opacity={earthshine}
            />
            <G clipPath={`url(#${id}lit)`}>
              <Path d={lit} fill={`url(#${id}face)`} />
              {seas.map(([dx, dy, rx, ry]) => (
                <Ellipse
                  key={`${dx}:${dy}`}
                  cx={cx + dx * r}
                  cy={cy + dy * r}
                  rx={rx * r}
                  ry={ry * r}
                  fill={sea.hex}
                  opacity={seaOpacity}
                />
              ))}
            </G>
            <Path
              d={lit}
              fill="none"
              stroke={rim.colour.hex}
              strokeWidth={rim.stroke}
              opacity={rim.opacity}
            />
          </G>
        </Svg>
      </View>
    </View>
  );
};

/** One moon for every surface: on the sky, or as a disc beside a date. */
export const MoonGlyph = (props: SkyProps | DiscProps) =>
  "variant" in props ? <MoonDisc {...props} /> : <SkyMoon {...props} />;

const styles = StyleSheet.create({
  frame: { ...StyleSheet.absoluteFill, direction: "ltr" },
  glyph: { position: "absolute", left: 0, top: 0 },
});
