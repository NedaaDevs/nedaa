import { use, useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { G, Path } from "react-native-svg";

import {
  PLAIN_HORIZON,
  SCENERY_VIEWBOX,
  TERRAIN_ART,
  type TerrainArt,
} from "@/components/ui/place-hero/terrainArt";
import { LiveSkyContext } from "@/components/ui/sky-background/useLiveSky";
import { TERRAIN_PAINT, type Brightness } from "@/constants/Palette";
import type { Terrain } from "@/constants/Terrain";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { horizonOf } from "@/utils/sky";

/** Test ids for the scenery's layers. */
export const SCENERY_PART = {
  HORIZON: "place-hero-horizon",
  TERRAIN: "place-hero-terrain",
} as const;

/** The band's size: drawn this tall, overhanging each side by this share. */
export const SCENERY = { height: 70, overhang: 0.04, drop: 2 } as const;

/** The art's fade in when a place first gets a terrain. */
export const SCENERY_FADE = { duration: 250 } as const;

/** An `#RRGGBB(AA)` ink as its opaque colour and its alpha. */
const splitInk = (hex: string) => ({
  color: hex.slice(0, 7),
  alpha: hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1,
});

type LayerProps = { width: number; ink: string };

const Band = ({ width, children }: { width: number; children: React.ReactNode }) => (
  <Svg
    width={width * (1 + 2 * SCENERY.overhang)}
    height={SCENERY.height}
    viewBox={SCENERY_VIEWBOX}
    preserveAspectRatio="none"
    style={{ marginLeft: -width * SCENERY.overhang }}>
    {children}
  </Svg>
);

const TerrainLayer = ({
  art,
  width,
  ink,
  horizon,
  brightness,
}: LayerProps & { art: TerrainArt; horizon: string; brightness: Brightness }) => {
  const paint = TERRAIN_PAINT[brightness];
  const near = splitInk(ink);
  return (
    <Band width={width}>
      <Path d={art.far} fill={ink} opacity={paint.farInk} />
      <Path d={art.far} fill={`${horizon}${paint.wash}`} />
      {art.caps ? <Path d={art.caps} fill={paint.caps} /> : null}
      {/* One group alpha, so overlapping shapes don't darken where they meet. */}
      <G opacity={near.alpha} fill={near.color}>
        {art.near.map(({ d, evenOdd }, index) => (
          // Two shapes may share a path, so the place in the list is the key.
          <Path key={index} d={d} fillRule={evenOdd ? "evenodd" : "nonzero"} />
        ))}
      </G>
    </Band>
  );
};

type Props = LayerProps & { terrain: Terrain | null; brightness: Brightness };

/** The land under the hero: a terrain's art, or the plain horizon. */
export const Scenery = ({ terrain, width, ink, brightness }: Props) => {
  const reduced = useReducedMotion();
  const sky = use(LiveSkyContext);
  const horizon = horizonOf(sky?.scene, brightness);
  // The first frame matches where the fade starts: art at once only with no fade.
  const shown = useSharedValue(terrain !== null && reduced ? 1 : 0);

  // Art fades in only over the plain horizon; one art swaps to the next at once.
  const hadArt = useRef(false);
  useEffect(() => {
    const arrived = terrain !== null && !hadArt.current;
    hadArt.current = terrain !== null;
    if (terrain === null) {
      shown.set(0);
    } else if (reduced || !arrived) {
      shown.set(1);
    } else {
      shown.set(0);
      shown.set(withTiming(1, SCENERY_FADE));
    }
  }, [terrain, reduced, shown]);

  const plainStyle = useAnimatedStyle(() => ({ opacity: 1 - shown.get() }));
  const terrainStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

  return (
    <>
      <Animated.View testID={SCENERY_PART.HORIZON} style={[styles.layer, plainStyle]}>
        <Band width={width}>
          <Path d={PLAIN_HORIZON} fill={ink} />
        </Band>
      </Animated.View>
      {terrain !== null ? (
        <Animated.View testID={SCENERY_PART.TERRAIN} style={[styles.layer, terrainStyle]}>
          <TerrainLayer
            art={TERRAIN_ART[terrain]}
            width={width}
            ink={ink}
            horizon={horizon}
            brightness={brightness}
          />
        </Animated.View>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
