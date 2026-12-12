import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";

import { useRestingSurface } from "@/components/ui/material/edge";
import { SCENERY, Scenery } from "@/components/ui/place-hero/scenery";
import { Pill, PILL_TONE } from "@/components/ui/pill";
import { Text } from "@/components/ui/text";
import { useBrightness } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { BRIGHTNESS, PLACE_HERO_PAINT, type Brightness } from "@/constants/Palette";
import type { PlaceHeroTone } from "@/constants/PlaceHero";
import type { Terrain } from "@/constants/Terrain";

/** Test ids for the hero's parts. */
export const PLACE_HERO_PART = {
  FRAME: "place-hero",
  PAINT: "place-hero-paint",
  SKYLINE: "place-hero-skyline",
  SCENERY: "place-hero-scenery",
} as const;

/** The note's ink: full over the light skyline's shade, set back on dark. */
export const HERO_NOTE_INK: Record<Brightness, number> = {
  [BRIGHTNESS.LIGHT]: 1,
  [BRIGHTNESS.DARK]: 0.8,
};

type Props = {
  tone: PlaceHeroTone;
  kicker: string;
  /** The place, or a question while none is known; it wraps when long. */
  title: string;
  subtitle: string;
  /** The land the place sits in; `null` draws a plain horizon. */
  terrain: Terrain | null;
};

/** The place the times are for, on its tone's tinted sky over its land. */
export const PlaceHero = ({ tone, kicker, title, subtitle, terrain }: Props) => {
  const { t } = useTranslation();
  const resting = useRestingSurface({ owner: PLACE_HERO_PART.FRAME, radius: "$hero" });
  const [size, setSize] = useState({ width: 0, height: 0 });

  const brightness = useBrightness();
  const paint = PLACE_HERO_PAINT[tone][brightness];
  const stops = paint.stops.map(({ color, at }) => `${color.hex} ${at}%`).join(", ");

  const onLayout = ({ nativeEvent }: LayoutChangeEvent) =>
    setSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });

  return (
    <VStack
      testID={PLACE_HERO_PART.FRAME}
      accessible
      accessibilityLabel={t("a11y.join", {
        first: t("a11y.join", { first: kicker, second: title }),
        second: subtitle,
      })}
      onLayout={onLayout}
      padding="$cardPad"
      borderRadius="$hero"
      overflow="hidden"
      style={resting.lift}>
      <View
        testID={PLACE_HERO_PART.PAINT}
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: paint.stops[paint.stops.length - 1].color.hex,
            experimental_backgroundImage: `linear-gradient(${paint.angle}deg, ${stops})`,
          },
        ]}
      />
      {size.width > 0 ? (
        // The page sky holds the one sun or moon; the hero draws none.
        <View
          testID={PLACE_HERO_PART.SCENERY}
          pointerEvents="none"
          style={styles.fill}
          {...HIDDEN_FROM_READER}>
          <View testID={PLACE_HERO_PART.SKYLINE} style={styles.skyline}>
            <Scenery
              terrain={terrain}
              width={size.width}
              ink={paint.skyline.hex}
              brightness={brightness}
            />
          </View>
        </View>
      ) : null}
      {resting.edge}
      <Pill dot tone={PILL_TONE.NEUTRAL} alignSelf="flex-start">
        {kicker}
      </Pill>
      <Text size="heading" bold typography="title" color="$fg" marginTop="$11">
        {title}
      </Text>
      <Text
        size="helper"
        fontWeight="500"
        typography="helper"
        color="$fg"
        opacity={HERO_NOTE_INK[brightness]}
        marginTop="$0.5">
        {subtitle}
      </Text>
    </VStack>
  );
};

const styles = StyleSheet.create({
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, direction: "ltr" },
  skyline: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: -SCENERY.drop,
    height: SCENERY.height,
  },
});
