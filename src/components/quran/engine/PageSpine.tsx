import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";

import { isDarkPaper } from "@/constants/Quran";
import type { QuranThemeType } from "@/enums/quran";
import { PageSide } from "@/enums/quranReader";
import { outerSideOf } from "@/utils/enginePageBox";

const WIDTH = 26;
// Faint enough that the ink over it keeps its contrast.
const SHADE = { LIGHT: ["#3C28001A", "#3C280000"], DARK: ["#00000059", "#00000000"] } as const;

type PageSpineProps = { page: number; quranTheme: QuranThemeType };

/** The paper's shade where the page meets the binding, opposite its outer edge. */
const PageSpine = ({ page, quranTheme }: PageSpineProps) => {
  const atLeft = outerSideOf(page) === PageSide.RIGHT;
  return (
    // Pinned LTR: a leaf's binding does not move with the app's language.
    <View pointerEvents="none" style={styles.leaf}>
      <LinearGradient
        colors={isDarkPaper(quranTheme) ? SHADE.DARK : SHADE.LIGHT}
        start={{ x: atLeft ? 0 : 1, y: 0 }}
        end={{ x: atLeft ? 1 : 0, y: 0 }}
        style={[styles.spine, atLeft ? { left: 0 } : { right: 0 }]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  leaf: { ...StyleSheet.absoluteFill, direction: "ltr" },
  spine: { position: "absolute", top: 0, bottom: 0, width: WIDTH },
});

export default PageSpine;
