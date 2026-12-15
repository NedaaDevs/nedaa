import { Circle } from "react-native-svg";

import { MUTASHABIHAT_DOT, QURAN_THEME_COLORS } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";

export const MUTASHABIHAT_DOT_ID = "mutashabihat-dot";

type MutashabihatDotProps = {
  // The mark's centre across, and its top, in the parent Svg's units.
  centreX: number;
  markTop: number;
  quranTheme: QuranThemeType;
};

// The dot over an ayah that has similar verses elsewhere in the Quran.
const MutashabihatDot = ({ centreX, markTop, quranTheme }: MutashabihatDotProps) => (
  <Circle
    testID={MUTASHABIHAT_DOT_ID}
    cx={centreX}
    cy={markTop - MUTASHABIHAT_DOT.lift + MUTASHABIHAT_DOT.size / 2}
    r={MUTASHABIHAT_DOT.size / 2}
    fill={QURAN_THEME_COLORS[quranTheme].markerColor}
  />
);

export default MutashabihatDot;
