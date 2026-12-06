import { Circle, Line, Path } from "react-native-svg";

import { Drawing, useDrawingInk } from "@/components/umrah/illustrations/Drawing";

const VIEW_BOX = [50, 16, 100, 106] as const;
const WIDTH = 92;

/** Idtiba, seen from behind so the person's right is on the right. */
// Hidden from screen readers: the line beside it says the same.
export const Idtiba = () => {
  const ink = useDrawingInk();
  return (
    <Drawing name="idtiba" viewBox={VIEW_BOX} width={WIDTH}>
      <Circle cx="100" cy="40" r="18" fill={ink.body} opacity={0.25} />
      <Path d="M94,56 H106 V66 H94 Z" fill={ink.body} opacity={0.2} />
      <Path d="M72,66 Q100,62 128,66 L132,115 Q100,118 68,115 Z" fill={ink.body} opacity={0.15} />
      <Line
        x1="68"
        y1="72"
        x2="55"
        y2="105"
        stroke={ink.body}
        strokeWidth="2"
        strokeLinecap="round"
        opacity={0.2}
      />
      <Line
        x1="132"
        y1="72"
        x2="145"
        y2="105"
        stroke={ink.body}
        strokeWidth="2"
        strokeLinecap="round"
        opacity={0.2}
      />
      {/* The rida under the right arm, both ends over the left shoulder. */}
      <Path
        d="M68,65 Q84,61 100,64 L133,96 L132,115 Q100,118 68,115 Z"
        fill={ink.cloth}
        stroke={ink.line}
        strokeWidth="1.5"
      />
      <Path d="M70,68 Q96,80 131,99" fill="none" stroke={ink.line} strokeWidth="1" opacity={0.5} />
      {/* The bare right shoulder. */}
      <Path
        d="M103,64 Q118,63 128,66 L132,90"
        fill="none"
        stroke={ink.line}
        strokeWidth="1.5"
        strokeDasharray="4,3"
      />
    </Drawing>
  );
};
