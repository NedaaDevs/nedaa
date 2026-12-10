import type { Dress, DressInfo, PageInfo } from "@quran.ws/qvp-react-native";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";

import EnginePage from "@/components/quran/engine/EnginePage";
import type { MushafVersion } from "@/enums/quran";
import type { EngineScheme, PageTone } from "@/enums/quranReader";
import type { EngineThemeColors } from "@/utils/engineTheme";
import { TOTAL_PAGES } from "@/constants/Quran";
import { mountedPages } from "@/utils/pagerWindow";

type EnginePagerProps = {
  page: number;
  pageUri: (page: number) => string;
  wordsUri: (page: number) => string;
  colors: EngineThemeColors;
  dress: Dress | null;
  version: MushafVersion;
  tone: PageTone;
  scheme: EngineScheme;
  onPageChange: (page: number) => void;
  onTap?: () => void;
  onPageLoad?: (info: PageInfo) => void;
  onDressChanged?: (info: DressInfo | null) => void;
};

// Engine pages turned by the engine's own swipe. The page in hand and its
// neighbours stay mounted so a turn shows a page that is already drawn.
const EnginePager = ({
  page,
  pageUri,
  wordsUri,
  onPageChange,
  onTap,
  onPageLoad,
  onDressChanged,
  ...look
}: EnginePagerProps) => {
  // The engine counts pages in reading order; add them to the page in hand.
  const turn = useCallback(
    (pages: number) => {
      const next = Math.min(TOTAL_PAGES, Math.max(1, page + pages));
      if (next !== page) onPageChange(next);
    },
    [page, onPageChange]
  );

  return (
    <View style={styles.fill}>
      {mountedPages(page).map((p) => {
        const current = p === page;
        return (
          <View
            key={p}
            style={[styles.fill, StyleSheet.absoluteFill, !current && styles.hidden]}
            pointerEvents={current ? "auto" : "none"}
            accessibilityElementsHidden={!current}
            importantForAccessibility={current ? "auto" : "no-hide-descendants"}>
            <EnginePage
              page={p}
              pageUri={pageUri(p)}
              wordsUri={wordsUri(p)}
              onSwipe={current ? turn : undefined}
              onTap={current ? onTap : undefined}
              onPageLoad={onPageLoad}
              onDressChanged={current ? onDressChanged : undefined}
              {...look}
            />
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { opacity: 0 },
});

export default EnginePager;
