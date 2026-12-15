import { StyleSheet, View } from "react-native";

import { MUTASHABIHAT_DOT, QURAN_THEME_COLORS } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";

export const MUTASHABIHAT_DOT_ID = "mutashabihat-dot";

type MutashabihatDotProps = {
  // The mark's centre across, and its top, in the parent's units.
  centreX: number;
  markTop: number;
  quranTheme: QuranThemeType;
};

// The dot over an ayah that has similar verses elsewhere in the Quran.
const MutashabihatDot = ({ centreX, markTop, quranTheme }: MutashabihatDotProps) => (
  <View
    testID={MUTASHABIHAT_DOT_ID}
    pointerEvents="none"
    style={[
      styles.dot,
      {
        left: centreX - MUTASHABIHAT_DOT.size / 2,
        top: markTop - MUTASHABIHAT_DOT.lift,
        backgroundColor: QURAN_THEME_COLORS[quranTheme].markerColor,
      },
    ]}
  />
);

const styles = StyleSheet.create({
  dot: {
    position: "absolute",
    width: MUTASHABIHAT_DOT.size,
    height: MUTASHABIHAT_DOT.size,
    borderRadius: MUTASHABIHAT_DOT.size / 2,
  },
});

export default MutashabihatDot;
