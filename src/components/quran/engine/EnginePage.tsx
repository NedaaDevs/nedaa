import {
  QvpPageView,
  type Dress,
  type DressInfo,
  type PageInfo,
  type QvpPageViewHandle,
} from "@quran.ws/qvp-react-native";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LayoutChangeEvent } from "react-native";

import { VStack } from "@/components/ui/vstack";
import EnginePageHolder from "@/components/quran/engine/EnginePageHolder";
import type { MushafVersion } from "@/enums/quran";
import type { EngineScheme, PageTone } from "@/enums/quranReader";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { legacyThemeFor, type EngineThemeColors } from "@/utils/engineTheme";
import { juzForPage } from "@/utils/juz";
import { localizedSurahName } from "@/utils/surahName";

type EnginePageProps = {
  page: number;
  pageUri: string;
  wordsUri: string;
  colors: EngineThemeColors;
  dress: Dress | null;
  version: MushafVersion;
  tone: PageTone;
  scheme: EngineScheme;
  onSwipe?: (pages: number) => void;
  onPageLoad?: (info: PageInfo) => void;
  onTap?: () => void;
  onDressChanged?: (info: DressInfo | null) => void;
};

// One engine page with today's cartouche and plaque beneath it.
const EnginePage = ({
  page,
  pageUri,
  wordsUri,
  colors,
  dress,
  version,
  tone,
  scheme,
  onSwipe,
  onPageLoad,
  onTap,
  onDressChanged,
}: EnginePageProps) => {
  const viewRef = useRef<QvpPageViewHandle>(null);
  const [viewHeight, setViewHeight] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [loadedPage, setLoadedPage] = useState<number | null>(null);

  const handleLoad = useCallback(
    (info: PageInfo) => {
      setLoadedPage(info.page);
      onPageLoad?.(info);
    },
    [onPageLoad]
  );
  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => setViewHeight(e.nativeEvent.layout.height),
    []
  );
  const handleSwipe = useCallback((e: { pages: number }) => onSwipe?.(e.pages), [onSwipe]);
  const { t } = useTranslation();
  const surah = getEnginePageIndex()?.firstAyahOn(page)?.surah ?? 1;
  const label = t("a11y.quran.pageInfo", {
    page,
    surah: localizedSurahName(surah),
    juz: juzForPage(page),
  });

  return (
    <VStack flex={1} style={{ backgroundColor: colors.paperColor }}>
      <QvpPageView
        ref={viewRef}
        style={{ flex: 1 }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        pageUri={pageUri}
        wordsUri={wordsUri}
        paperColor={colors.paperColor}
        defaultInk={colors.defaultInk}
        theme={colors.theme}
        dress={dress}
        zoomEnabled
        onPageLoad={handleLoad}
        onSwipe={handleSwipe}
        onEmptyTap={onTap}
        onWordTap={onTap}
        onDressChanged={onDressChanged ? (e) => onDressChanged(e.info) : undefined}
        onLayout={handleLayout}
        onZoomChanged={(z) => setZoom(z.zoom)}
      />
      <EnginePageHolder
        viewRef={viewRef}
        page={page}
        viewHeight={viewHeight}
        zoom={zoom}
        loadedPage={loadedPage}
        version={version}
        quranTheme={legacyThemeFor({ tone, scheme })}
      />
    </VStack>
  );
};

export default EnginePage;
