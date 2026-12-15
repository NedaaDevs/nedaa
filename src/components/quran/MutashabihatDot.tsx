import { Circle } from "react-native-svg";

import { MUTASHABIHAT_DOT } from "@/constants/Quran";

export const MUTASHABIHAT_DOT_ID = "mutashabihat-dot";

type MutashabihatDotProps = {
  // The dot's centre, in the parent Svg's units.
  centreX: number;
  centreY: number;
  colour: string;
};

// The dot over an ayah that has similar verses elsewhere in the Quran.
const MutashabihatDot = ({ centreX, centreY, colour }: MutashabihatDotProps) => (
  <Circle
    testID={MUTASHABIHAT_DOT_ID}
    cx={centreX}
    cy={centreY}
    r={MUTASHABIHAT_DOT.size / 2}
    fill={colour}
  />
);

export default MutashabihatDot;
