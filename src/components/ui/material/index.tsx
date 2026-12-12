import type { ComponentProps, RefObject } from "react";
import { Platform, StyleSheet, type ViewInstance } from "react-native";
import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { getTokenValue, View, type RadiusTokens } from "tamagui";

import { HighlightEdge, useElevationShadow } from "@/components/ui/material/edge";
import {
  chooseMaterialSurface,
  MATERIAL_SURFACE,
  type MaterialSurface,
} from "@/components/ui/material/surface";
import { useBrightness, useThemeColor } from "@/components/ui/theme-color";
import {
  BLUR_INTENSITY,
  BLUR_REDUCTION,
  BLUR_TINT,
  GLASS_TINT_ALPHA,
  type BlurLevel,
} from "@/constants/Blur";
import { ELEVATION_LEVEL, type ElevationLevel } from "@/constants/Elevation";
import { PlatformType } from "@/enums/app";
import { useReduceTransparency } from "@/hooks/useReduceTransparency";
import { hexAlpha } from "@/utils/hexAlpha";

/** The surfaces a material can draw; each pairs a theme colour with a blur. */
export const MATERIAL = {
  FLOAT: "float",
  /** The float material of the tab bar and the mini player, which iOS 26 draws as Liquid Glass. */
  BAR: "bar",
  SHEET_HEADER: "sheetHeader",
  GLASS: "glass",
} as const;

export type MaterialName = (typeof MATERIAL)[keyof typeof MATERIAL];

/** Which corners a material rounds: a sheet header meets its body square. */
const CORNERS = { ALL: "all", TOP: "top" } as const;
type Corners = (typeof CORNERS)[keyof typeof CORNERS];

type MaterialSpec = {
  color: string;
  blur: BlurLevel;
  corners: Corners;
  elevation: ElevationLevel;
  /** Drawn as the system's Liquid Glass where the device has it. */
  liquidGlass: boolean;
};

/** The float surface, which the bar shares wherever the system draws no glass. */
const FLOAT_SPEC = {
  color: "$surfaceFloat",
  blur: "FLOAT",
  corners: CORNERS.ALL,
  elevation: ELEVATION_LEVEL.E2,
} as const;

const MATERIAL_SPEC = {
  [MATERIAL.FLOAT]: { ...FLOAT_SPEC, liquidGlass: false },
  [MATERIAL.BAR]: { ...FLOAT_SPEC, liquidGlass: true },
  [MATERIAL.SHEET_HEADER]: {
    color: "$surfaceFloat",
    blur: "SHEET",
    corners: CORNERS.TOP,
    elevation: ELEVATION_LEVEL.E0,
    liquidGlass: false,
  },
  [MATERIAL.GLASS]: {
    color: "$surfaceGlass",
    blur: "FLOAT",
    corners: CORNERS.ALL,
    elevation: ELEVATION_LEVEL.E2,
    liquidGlass: false,
  },
} as const satisfies Record<MaterialName, MaterialSpec>;

const cornerRadii = (corners: Corners, radius: number) =>
  corners === CORNERS.TOP
    ? { borderTopStartRadius: radius, borderTopEndRadius: radius }
    : { borderRadius: radius };

/** A radius token; the native blur view takes it in points. */
type MaterialRadius = Extract<RadiusTokens, `$${string}`>;

const OPAQUE_ALPHA = "FF";

/** The colour with its alpha channel set to full. */
const opaque = (hex: string): string => `${hex.slice(0, 7)}${OPAQUE_ALPHA}`;

/** The tint layer's fill: none over glass, the colour over a blur, else opaque. */
const tintFill = (surface: MaterialSurface, tint: string): string | undefined => {
  if (surface === MATERIAL_SURFACE.GLASS) return undefined;
  if (surface === MATERIAL_SURFACE.BLUR) return tint;
  return opaque(tint);
};

type MaterialProps = ComponentProps<typeof View> & {
  material: MaterialName;
  radius?: MaterialRadius;
  /** Android only: the view whose pixels the blur reads. */
  blurTarget?: RefObject<ViewInstance | null>;
  /** Draws a hairline just inside the edge, for a surface over a bright sky. */
  ring?: boolean;
};

/** The hairline ring's width, under a point so it reads as an edge. */
const RING_WIDTH = 0.5;

/** Test id of the layer that paints a material's tint. */
const MATERIAL_TINT_ID = "material-tint";

/** The tint layer's test id, prefixed with the owner's id if there is one. */
export const materialTintId = (owner?: string): string =>
  owner ? `${owner}-${MATERIAL_TINT_ID}` : MATERIAL_TINT_ID;

/** The system glass's look: frosted, not the see-through `clear`. */
const GLASS_STYLE = "regular";

/** iOS 26 draws Liquid Glass; some of its early builds lack the API, so both are checked. */
const deviceHasLiquidGlass = (): boolean => isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** The surface a material draws on this device, in this theme's settings. */
export const useMaterialSurface = (
  material: MaterialName,
  blurTarget?: RefObject<ViewInstance | null>
): MaterialSurface => {
  const reduceTransparency = useReduceTransparency();
  return chooseMaterialSurface({
    platform: Platform.OS === PlatformType.ANDROID ? PlatformType.ANDROID : PlatformType.IOS,
    apiLevel: typeof Platform.Version === "number" ? Platform.Version : 0,
    reduceTransparency,
    hasBlurTarget: blurTarget != null,
    liquidGlass: MATERIAL_SPEC[material].liquidGlass && deviceHasLiquidGlass(),
  });
};

/**
 * A tinted, blurred surface with a lit top edge; system glass where iOS draws it,
 * opaque where blur is unavailable.
 */
export const Material = ({
  material,
  radius = "$card",
  blurTarget,
  ring = false,
  children,
  style,
  ...props
}: MaterialProps) => {
  const spec = MATERIAL_SPEC[material];
  const tint = useThemeColor(spec.color);
  const hairline = useThemeColor("$hairline");
  const brightness = useBrightness();
  const surface = useMaterialSurface(material, blurTarget);
  const corner = getTokenValue(radius, "radius");
  const radii = cornerRadii(spec.corners, corner);
  const lift = useElevationShadow(spec.elevation);
  const blurs = surface === MATERIAL_SURFACE.BLUR;
  const glass = surface === MATERIAL_SURFACE.GLASS;

  return (
    <View {...props} style={[radii, { boxShadow: lift }, style]}>
      {blurs && (
        <BlurView
          intensity={BLUR_INTENSITY[spec.blur]}
          tint={BLUR_TINT[brightness]}
          blurReductionFactor={BLUR_REDUCTION}
          blurMethod="dimezisBlurViewSdk31Plus"
          blurTarget={blurTarget}
          style={[StyleSheet.absoluteFill, radii, { overflow: "hidden" }]}
        />
      )}
      {glass && (
        <GlassView
          glassEffectStyle={GLASS_STYLE}
          tintColor={hexAlpha(tint, GLASS_TINT_ALPHA[brightness])}
          // The app keeps its own theme, which may differ from the phone's.
          colorScheme={brightness}
          style={[StyleSheet.absoluteFill, radii]}
        />
      )}
      {/* Over the blur, as CSS paints a background over its backdrop filter.
          Glass carries its own tint, so this layer only draws the ring there. */}
      <View
        testID={materialTintId(props.testID)}
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          radii,
          {
            backgroundColor: tintFill(surface, tint),
            boxShadow: ring ? `inset 0 0 0 ${RING_WIDTH}px ${hairline}` : undefined,
          },
        ]}
      />
      {/* The system lights glass's edge itself. */}
      {!glass && <HighlightEdge owner={props.testID} radius={radius} />}
      {children}
    </View>
  );
};
