import { Circle } from "react-native-svg";

import { MUTASHABIHAT_DOT, QURAN_THEME_COLORS } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";

export const MUTASHABIHAT_DOT_ID = "mutashabihat-dot";

type MutashabihatDotProps = {
  // The dot's centre, in the parent Svg's units.
  centreX: number;
  centreY: number;
  quranTheme: QuranThemeType;
};

// The dot over an ayah that has similar verses elsewhere in the Quran.
const MutashabihatDot = ({ centreX, centreY, quranTheme }: MutashabihatDotProps) => (
  <Circle
    testID={MUTASHABIHAT_DOT_ID}
    cx={centreX}
    cy={centreY}
    r={MUTASHABIHAT_DOT.size / 2}
    fill={QURAN_THEME_COLORS[quranTheme].markerColor}
  />
);

export default MutashabihatDot;
