import { useState, type ReactNode } from "react";

import { Box } from "@/components/ui/box";
import { HighlightEdge } from "@/components/ui/material/edge";
import { SkyPaint } from "@/components/ui/sky-background/SkyPaint";
import { useLiveSky } from "@/components/ui/sky-background/useLiveSky";

/** A card painted with the sky over its place now. */
export const PlaceSky = ({ children }: { children: ReactNode }) => {
  const { scene, hijriDay, isRTL } = useLiveSky();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  return (
    <Box
      borderRadius="$card"
      overflow="hidden"
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }>
      {/* Before the card is measured, the sky's own ground stands in. */}
      <Box position="absolute" inset={0} style={{ backgroundColor: scene.underlay }}>
        {size ? (
          <SkyPaint
            scene={scene}
            // The card's arc carries the sun or moon.
            celestial={undefined}
            bodies={false}
            hijriDay={hijriDay}
            isRTL={isRTL}
            reduced
            {...size}
          />
        ) : null}
      </Box>
      <Box
        position="absolute"
        inset={0}
        pointerEvents="none"
        borderWidth={1}
        borderColor="$border"
        borderRadius="$card"
      />
      <HighlightEdge radius="$card" />
      {children}
    </Box>
  );
};
