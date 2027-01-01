import { useTranslation } from "react-i18next";
import { Circle, Line, Path } from "react-native-svg";

import { Drawing, useDrawingInk, type DrawingLook } from "@/components/umrah/illustrations/Drawing";

const VIEW_BOX = [0, 0, 200, 200] as const;
const WIDTH = 196;

/** 1 Black Stone, 2 Yemeni Corner, 3 Hijr Ismail. */
const BADGES = [
  { n: 1, x: 186, y: 84 },
  { n: 2, x: 100, y: 159 },
  { n: 3, x: 73, y: 73 },
] as const;

/** The Kaaba from above, north up: a map, so it never mirrors. */
// Tawaf runs counter-clockwise from the Black Stone at the east corner.
export const KaabaPlan = ({ width = WIDTH, decorative = false }: DrawingLook) => {
  const { t } = useTranslation();
  const ink = useDrawingInk();
  return (
    <Drawing
      name="kaaba"
      viewBox={VIEW_BOX}
      width={width}
      label={decorative ? undefined : t("a11y.umrah.drawing.kaaba")}
      badges={decorative ? [] : BADGES}>
      <Circle cx="100" cy="100" r="74" fill="none" stroke={ink.body} opacity={0.18} />
      {/* From the Yemeni Corner to the Black Stone, where the round's dua is said. */}
      <Path
        d="M100,174 A74,74 0 0 0 173.59,107.73"
        fill="none"
        stroke={ink.line}
        strokeWidth="6"
        strokeLinecap="round"
        opacity={0.28}
      />
      <Path
        d="M172.88,87.15 A74,74 0 1 0 171.80,117.90"
        fill="none"
        stroke={ink.line}
        strokeWidth="1.5"
      />
      <Path
        d="M174.96,125.90 L171.80,117.90 L165.26,123.50"
        fill="none"
        stroke={ink.line}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Hijr Ismail, on the north-west face. */}
      <Path
        d="M95,61 A24.04,24.04 0 0 0 61,95"
        fill={ink.cloth}
        stroke={ink.line}
        strokeWidth="1.5"
      />
      <Path d="M100,56 L144,100 L100,144 L56,100 Z" fill={ink.body} opacity={0.72} />
      {/* The Black Stone line, where each round starts and ends. */}
      <Line
        x1="144"
        y1="100"
        x2="196"
        y2="100"
        stroke={ink.line}
        strokeWidth="1.5"
        strokeDasharray="4,3"
      />
      <Circle cx="144" cy="100" r="4.5" fill={ink.line} />
    </Drawing>
  );
};
