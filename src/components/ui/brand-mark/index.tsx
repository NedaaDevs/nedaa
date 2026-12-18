import Svg, { G, Path } from "react-native-svg";

import { BRAND_MARK } from "@/constants/BrandMark";

const { canvas, offset, scale, path } = BRAND_MARK;

type Props = {
  /** The square's side, in points. */
  size: number;
  color: string;
  /** The mark's share of the square; under 1 leaves a margin round it. */
  inset?: number;
  opacity?: number;
  /** Test id for the drawn path. */
  testID?: string;
};

/**
 * The app's mark as a vector, one colour: the icon's own drawing. It is
 * decoration, so the screen reader passes over it; the caller names it if needed.
 */
export const BrandMark = ({ size, color, inset = 1, opacity, testID }: Props) => {
  // A wider view box draws the mark smaller about the same centre.
  const view = canvas / inset;
  const start = (canvas - view) / 2;
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`${start} ${start} ${view} ${view}`}
      opacity={opacity}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <G transform={`translate(${offset.x} ${offset.y}) scale(${scale})`}>
        <Path testID={testID} d={path} fill={color} />
      </G>
    </Svg>
  );
};
