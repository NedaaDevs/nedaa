import type { ComponentType, ReactNode } from "react";
import Svg, { Circle, Path } from "react-native-svg";

import { PRAYER_ID, type PrayerId } from "@/constants/Prayer";

type GlyphProps = { size?: number; color?: string; strokeWidth?: number };

/** A prayer's glyph on a 24 box, sized and coloured by `Icon`. */
export type PrayerGlyph = ComponentType<GlyphProps>;

/** Wraps a glyph's paths in the family's box and stroke. */
const glyph = (paths: (color: string, strokeWidth: number) => ReactNode): PrayerGlyph => {
  const Glyph = ({ size = 24, color = "currentColor", strokeWidth = 1.7 }: GlyphProps) => (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round">
      {paths(color, strokeWidth)}
    </Svg>
  );
  return Glyph;
};

/** Dawn: light along the horizon before the sun, and the morning star. */
const Fajr = glyph(() => (
  <>
    <Path d="M3 18h18" />
    <Path d="M6.5 18a5.5 5.5 0 0 1 11 0" strokeDasharray="1.6 2.4" />
    <Path d="M17.5 4.5v3.4M15.8 6.2h3.4" />
  </>
));

/** Midday: the sun high over the horizon, with its rays. */
const Dhuhr = glyph(() => (
  <>
    <Circle cx={12} cy={9} r={3.3} />
    <Path d="M12 2.2v1.3M12 14.5v1.3M5.2 9h1.3M17.5 9h1.3M7.2 4.2l.9.9M15.9 12.9l.9.9M16.8 4.2l-.9.9M8.1 12.9l-.9.9" />
    <Path d="M3 20h18" />
  </>
));

/** Afternoon: the sun low, and a stick casting its long shadow. */
const Asr = glyph((_, strokeWidth) => (
  <>
    <Circle cx={17} cy={7.5} r={2.8} />
    <Path d="M7 20v-8" />
    <Path d="M3 20h18" />
    <Path d="M7 20h7.5" strokeWidth={strokeWidth * 1.9} strokeOpacity={0.45} />
  </>
));

/** Sunset: half a sun on the horizon, and its reflection. */
const Maghrib = glyph(() => (
  <>
    <Path d="M6.5 16a5.5 5.5 0 0 1 11 0" />
    <Path d="M3 16h18" />
    <Path d="M7.5 19.5h9" strokeOpacity={0.55} />
    <Path d="M12 5.5v2M5.6 9.2l1.3 1M18.4 9.2l-1.3 1" />
  </>
));

/** Night: the crescent and a star. */
const Isha = glyph(() => (
  <>
    <Path d="M14.5 4.2a7.6 7.6 0 1 0 5.3 12.3 6.2 6.2 0 0 1-5.3-12.3z" />
    <Path d="M18.5 3.5v3M17 5h3" />
  </>
));

/** Each prayer's glyph, the same on its card and in its sheet. */
export const PRAYER_ICONS: Record<PrayerId, PrayerGlyph> = {
  [PRAYER_ID.FAJR]: Fajr,
  [PRAYER_ID.DHUHR]: Dhuhr,
  [PRAYER_ID.ASR]: Asr,
  [PRAYER_ID.MAGHRIB]: Maghrib,
  [PRAYER_ID.ISHA]: Isha,
};
