import { Circle, Path } from "react-native-svg";

import { Drawing, useDrawingInk, type DrawingLook } from "@/components/umrah/illustrations/Drawing";

const VIEW_BOX = [0, 0, 200, 104] as const;
const WIDTH = 180;

/** 1 shaved, 2 trimmed. */
const BADGES = [
  { n: 1, x: 56, y: 94 },
  { n: 2, x: 144, y: 94 },
] as const;

/** Two heads from behind: shaved, and trimmed evenly all over. */
// Hidden from screen readers: the key beside it says the same.
export const HairHeads = ({ width = WIDTH, decorative = false }: DrawingLook) => {
  const ink = useDrawingInk();
  return (
    <Drawing name="heads" viewBox={VIEW_BOX} width={width} badges={decorative ? [] : BADGES}>
      <Circle cx="56" cy="54" r="28" fill={ink.body} opacity={0.25} />
      <Circle
        cx="56"
        cy="54"
        r="28"
        fill="none"
        stroke={ink.line}
        strokeDasharray="2,3"
        opacity={0.6}
      />
      <Circle cx="144" cy="54" r="28" fill={ink.body} opacity={0.25} />
      {/* Short hair left evenly over the whole head. */}
      <Path
        d="M113,60 A31,31 0 1 1 175,60 Q160,52 144,52 Q128,52 113,60 Z"
        fill={ink.cloth}
        stroke={ink.line}
        strokeWidth="1.5"
      />
      <Path
        d="M119,48 Q144,38 169,48"
        fill="none"
        stroke={ink.line}
        strokeWidth="1"
        opacity={0.5}
      />
    </Drawing>
  );
};
