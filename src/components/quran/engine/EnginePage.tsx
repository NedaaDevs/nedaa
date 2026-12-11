import {
  QvpPageView,
  type Dress,
  type DressInfo,
  type PageInfo,
  type QvpPageViewHandle,
} from "@quran.ws/qvp-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LayoutChangeEvent } from "react-native";

import { VStack } from "@/components/ui/vstack";
import PageHeader from "@/components/quran/PageHeader";
import EnginePageHolder from "@/components/quran/engine/EnginePageHolder";
import type { MushafVersion } from "@/enums/quran";
import { PageHeadForm, type EngineScheme, type PageSide, type PageTone } from "@/enums/quranReader";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { ENGINE_INK_INSET, type EngineFill, type EnginePageBox } from "@/utils/enginePageBox";
import { AppLogger } from "@/utils/appLogger";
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
  // The page view between the header and the page number, and how it fills it.
  box: EnginePageBox;
  fill: EngineFill;
  side: PageSide;
  // The spacing that fills this box, measured on an ordinary page.
  onFillSpacing?: (spacing: number) => void;
  onSwipe?: (pages: number) => void;
  onPageLoad?: (info: PageInfo) => void;
  onTap?: () => void;
  onDressChanged?: (info: DressInfo | null) => void;
};

const log = AppLogger.create("quran-engine");

// One engine page between its running header and its page-number band.
const EnginePage = ({
  page,
  pageUri,
  wordsUri,
  colors,
  dress,
  version,
  tone,
  scheme,
  box,
  fill,
  side,
  onFillSpacing,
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
  const juz = juzForPage(page);
  const surahName = localizedSurahName(surah);
  const label = t("a11y.quran.pageInfo", { page, surah: surahName, juz });
  const quranTheme = legacyThemeFor({ tone, scheme });

  useEffect(() => {
    const api = viewRef.current;
    if (!onFillSpacing || !fill.fillHeight || loadedPage !== page || !api) return;
    let live = true;
    api
      .layoutLineSpacingToFill()
      .then((spacing) => live && spacing >= 1 && onFillSpacing(spacing))
      // Pages 1 and 2 keep the estimated spacing; the failure is on record.
      .catch((error: unknown) =>
        log.w("Page", `Fill spacing not measured on page ${page}: ${String(error)}`)
      );
    return () => {
      live = false;
    };
  }, [onFillSpacing, fill.fillHeight, loadedPage, page, box.w, box.h]);

  return (
    <VStack style={{ backgroundColor: colors.paperColor }}>
      <PageHeader
        form={PageHeadForm.LINE}
        surahName={surahName}
        surahNumber={surah}
        juz={juz}
        version={version}
        quranTheme={quranTheme}
        inset={Math.round(box.w * ENGINE_INK_INSET)}
      />
      <QvpPageView
        ref={viewRef}
        style={{ width: box.w, height: box.h, alignSelf: "center" }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        pageUri={pageUri}
        wordsUri={wordsUri}
        paperColor={colors.paperColor}
        defaultInk={colors.defaultInk}
        theme={colors.theme}
        dress={dress}
        fillHeight={fill.fillHeight}
        lineSpacing={fill.fillHeight ? undefined : fill.lineSpacing}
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
        quranTheme={quranTheme}
        side={side}
      />
    </VStack>
  );
};

export default EnginePage;
