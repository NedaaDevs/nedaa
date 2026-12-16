import Svg, { G, Path } from "react-native-svg";

import { BRAND_MARK } from "@/constants/BrandMark";
import { SPLASH_LOGO_SIZE, SPLASH_MARK_SCALE, SPLASH_PART } from "@/constants/Splash";

const { canvas, offset, scale, path } = BRAND_MARK;
// A wider view box draws the mark smaller about the same centre.
const VIEW_SIZE = canvas / SPLASH_MARK_SCALE;
const VIEW_START = (canvas - VIEW_SIZE) / 2;

/** The splash image's logo as a vector, so it draws in the cover's first frame. */
export const SplashMark = ({ color }: { color: string }) => (
  <Svg
    width={SPLASH_LOGO_SIZE}
    height={SPLASH_LOGO_SIZE}
    viewBox={`${VIEW_START} ${VIEW_START} ${VIEW_SIZE} ${VIEW_SIZE}`}>
    <G transform={`translate(${offset.x} ${offset.y}) scale(${scale})`}>
      <Path testID={SPLASH_PART.MARK} d={path} fill={color} />
    </G>
  </Svg>
);
