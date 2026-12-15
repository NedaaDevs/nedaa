import {
  QvpPageView,
  type Dress,
  type DressInfo,
  type PageInfo,
  type QvpPageViewHandle,
} from "@quran.ws/qvp-react-native";
import { Fragment, use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type LayoutChangeEvent, type ViewInstance } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import { VStack } from "@/components/ui/vstack";
import EngineAyahMarks from "@/components/quran/engine/EngineAyahMarks";
import EnginePageRunningHead from "@/components/quran/engine/EnginePageRunningHead";
import EnginePageHolder from "@/components/quran/engine/EnginePageHolder";
import EnginePageMarginTap from "@/components/quran/engine/EnginePageMarginTap";
import { BarsArrivingContext } from "@/components/quran/engine/chrome/barsArriving";
import { PAGE_SCROLLS, PageInkContext, inkAt } from "@/components/quran/engine/hide/pageInk";
import { usePageHide } from "@/components/quran/engine/hide/usePageHide";
import type { PagePress } from "@/components/quran/engine/sheet/pagePress";
import { useAyahPress } from "@/components/quran/engine/sheet/useAyahPress";
import { useEngineTajweed } from "@/components/quran/engine/useEngineTajweed";
import { pageBookmarksLabel, usePageBookmarks } from "@/components/quran/engine/usePageBookmarks";
import { pageTapId, usePageBodyTap } from "@/components/quran/engine/usePageTap";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import type { EngineScheme, PageSide, PageTone } from "@/enums/quranReader";
import { useRecitation } from "@/hooks/useRecitation";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { getEnginePageIndex, surahForPage } from "@/services/quran-engine/engineAtlas";
import { type EngineFill, type EnginePageBox } from "@/utils/enginePageBox";
import { measureInWindow } from "@/utils/measureInWindow";
import { AppLogger } from "@/utils/appLogger";
import { PAGE_TAP_PART, type PageTapHandler } from "@/utils/readerGestures";
import { legacyThemeFor, type EngineThemeColors } from "@/utils/engineTheme";
import { isZoomedIn } from "@/utils/engineZoom";
import { similarMarkInkFor } from "@/utils/engineTajweed";
import { juzForPage } from "@/utils/juz";
import { recitationBand } from "@/utils/recitationFollow";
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
  // The part of the screen the page shows through. A taller box shows its
  // middle there: the opening pages' few lines sit centred in the page.
  shown?: EnginePageBox;
  // Off where the reader draws the header itself, above a scrolling page.
  head?: boolean;
  side: PageSide;
  // The spacing that fills this box, measured on an ordinary page.
  onFillSpacing?: (spacing: number) => void;
  onSwipe?: (pages: number) => void;
  onPageLoad?: (info: PageInfo) => void;
  onTap?: PageTapHandler;
  onDressChanged?: (info: DressInfo | null) => void;
  // Whether the reader has this page zoomed in.
  onZoomed?: (page: number, zoomed: boolean) => void;
  // Whether a page of this page's spread is zoomed in.
  spreadZoomed?: boolean;
  // The sheet a long-press opens; the reader supplies it. None: no long-press.
  renderPress?: (press: PagePress, quranTheme: QuranThemeType, close: () => void) => ReactNode;
  // Whether the sheet a long-press opened is open on this page.
  onPressOpen?: (page: number, open: boolean) => void;
  // Whether this page is the one in hand, not a mounted neighbour.
  active?: boolean;
};

export const ENGINE_PAGE_WINDOW = "engine-page-window";
export const ENGINE_PAGE_READER = "engine-page-reader";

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
  shown = box,
  head = true,
  side,
  onFillSpacing,
  onSwipe,
  onPageLoad,
  onTap,
  onDressChanged,
  onZoomed,
  spreadZoomed = false,
  renderPress,
  onPressOpen,
  active = true,
}: EnginePageProps) => {
  const viewRef = useRef<QvpPageViewHandle>(null);
  const [viewHeight, setViewHeight] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [loadedPage, setLoadedPage] = useState<number | null>(null);
  // Counts the engine's loads: a view mounted again loads the same page anew.
  const [loads, setLoads] = useState(0);

  // The last line's lowest ink in window points, for the Hide ayahs row.
  const reportInk = use(PageInkContext);
  const readerRef = useRef<ViewInstance>(null);
  // Ink measured after the page left or began to scroll is not reported.
  const inkLive = useRef(false);
  // Each read is numbered: a measure that lands after a newer read is dropped.
  const inkRead = useRef(0);
  const reportLowestInk = (lowestInk: number | null) => {
    const read = ++inkRead.current;
    if (!reportInk || !head) return;
    if (lowestInk === null) return reportInk(page, null);
    void measureInWindow(readerRef.current).then((box) => {
      if (!inkLive.current || read !== inkRead.current) return;
      reportInk(page, box ? inkAt(box.y + lowestInk) : null);
    });
  };
  useEffect(() => {
    inkLive.current = head;
    if (!head) reportInk?.(page, PAGE_SCROLLS);
    return () => {
      inkLive.current = false;
      reportInk?.(page, null);
    };
  }, [reportInk, page, head]);

  const handleLoad = useCallback(
    (info: PageInfo) => {
      setLoadedPage(info.page);
      setLoads((count) => count + 1);
      onPageLoad?.(info);
    },
    [onPageLoad]
  );
  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => setViewHeight(e.nativeEvent.layout.height),
    []
  );
  const handleSwipe = useCallback((e: { pages: number }) => onSwipe?.(e.pages), [onSwipe]);
  const handleZoom = useCallback(
    (e: { zoom: number }) => {
      setZoom(e.zoom);
      onZoomed?.(page, isZoomedIn(e.zoom));
    },
    [onZoomed, page]
  );
  // Either page of a zoomed spread keeps its bands' drags for the pan.
  const bandsZoomed = isZoomedIn(zoom) || spreadZoomed;
  // A page that leaves takes its zoom with it.
  useEffect(() => () => onZoomed?.(page, false), [onZoomed, page]);
  const { t } = useTranslation();
  const surah = surahForPage(page);
  const juz = juzForPage(page);
  const surahName = localizedSurahName(surah);
  const bookmarks = usePageBookmarks(page);
  const label = [
    t("a11y.quran.pageInfo", { page, surah: surahName, juz }),
    pageBookmarksLabel(bookmarks, t),
  ]
    .filter(Boolean)
    .join(". ");
  const quranTheme = legacyThemeFor({ tone, scheme });
  const opens = renderPress !== undefined;
  const hide = usePageHide({ page, viewRef, loadedPage, loads, colors });
  // The body's touches carry the stamps the long-press and the reveal go by.
  const meantForBars = use(BarsArrivingContext);
  const bodyDownAt = useRef<number | undefined>(undefined);
  const ayahPress = useAyahPress({
    page,
    viewRef,
    quranTheme,
    enabled: opens,
    active,
    hidden: hide.ayahHidden,
    arriving: () => meantForBars(bodyDownAt.current),
  });
  const tajweed = useEngineTajweed({ page, viewRef, loadedPage, tone, scheme });
  const pressOpen = ayahPress.press != null;
  useEffect(() => {
    if (!pressOpen) return;
    onPressOpen?.(page, true);
    return () => onPressOpen?.(page, false);
  }, [pressOpen, onPressOpen, page]);
  const playing = useRecitation();
  const still = useReducedMotion();
  const index = getEnginePageIndex();
  const wash = QURAN_THEME_COLORS[quranTheme].highlightColor;
  const recited = index && recitationBand({ playing, page, index, colour: wash, still });
  // The recitation's band sits under the pressed ayah's.
  const bands = recited ? [...ayahPress.bands, recited] : ayahPress.bands;
  // While the page hides words, a tap on its text shows the next one.
  const reveal = hide.nextWord;
  const bodyTap = usePageBodyTap(
    reveal
      ? (touch) => {
          if (!meantForBars(touch?.downAt)) reveal();
        }
      : onTap,
    (at) => {
      bodyDownAt.current = at;
    }
  );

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

  // The screen reader's element wraps the engine's view: that native view is a
  // plain UIView and has no setter for RN's accessibility action events.
  const pageView = (
    <View
      ref={readerRef}
      testID={ENGINE_PAGE_READER}
      style={{ width: box.w, height: box.h, alignSelf: "center" }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      accessibilityActions={ayahPress.accessibilityActions}
      accessibilityHint={ayahPress.accessibilityHint}
      onAccessibilityAction={ayahPress.onAccessibilityAction}>
      <View
        testID={pageTapId(page, PAGE_TAP_PART.BODY)}
        style={{ width: box.w, height: box.h }}
        {...bodyTap}>
        <GestureDetector gesture={ayahPress.gesture}>
          <QvpPageView
            ref={viewRef}
            style={{ width: box.w, height: box.h }}
            pageUri={pageUri}
            wordsUri={wordsUri}
            lettersUri={tajweed.lettersUri}
            styles={tajweed.styles}
            paperColor={colors.paperColor}
            defaultInk={colors.defaultInk}
            theme={colors.theme}
            dress={dress}
            fillHeight={fill.fillHeight}
            lineSpacing={fill.fillHeight ? undefined : fill.lineSpacing}
            zoomEnabled
            onPageLoad={handleLoad}
            onSwipe={handleSwipe}
            onDressChanged={onDressChanged ? (e) => onDressChanged(e.info) : undefined}
            onLayout={handleLayout}
            onZoomChanged={handleZoom}
            // The engine's selection owns the long-press while on; the sheet
            // needs it.
            selectionEnabled={!opens}
            highlights={bands}
            mask={hide.mask}
          />
        </GestureDetector>
      </View>
      {/* The marks take no touch: a tap on one lands on the body below. */}
      <EngineAyahMarks
        viewRef={viewRef}
        page={page}
        loadedPage={loadedPage}
        loads={loads}
        zoom={zoom}
        viewWidth={box.w}
        viewHeight={box.h}
        spacing={fill.fillHeight ? "fill" : fill.lineSpacing}
        dress={dress}
        side={side}
        quranTheme={quranTheme}
        similarInk={similarMarkInkFor({ tone, scheme }, colors.defaultInk, tajweed.drawn)}
        bookmarks={bookmarks}
      />
    </View>
  );

  // The part of the box above the window, in a box taller than its window.
  const above = Math.max(0, (box.h - shown.h) / 2);

  return (
    <VStack style={{ width: shown.w, backgroundColor: colors.paperColor }}>
      {head && (
        <EnginePageRunningHead
          page={page}
          version={version}
          quranTheme={quranTheme}
          width={shown.w}
          onTap={onTap}
          onSwipe={onSwipe}
          zoomed={bandsZoomed}
        />
      )}
      {above > 0 ? (
        <View testID={ENGINE_PAGE_WINDOW} style={[styles.window, { height: shown.h }]}>
          <View style={{ marginTop: -above }}>{pageView}</View>
        </View>
      ) : (
        pageView
      )}
      <EnginePageMarginTap
        page={page}
        part={PAGE_TAP_PART.FOOT}
        onTap={onTap}
        onSwipe={onSwipe}
        zoomed={bandsZoomed}>
        <EnginePageHolder
          viewRef={viewRef}
          page={page}
          viewHeight={Math.max(0, viewHeight - above)}
          zoom={zoom}
          loadedPage={loadedPage}
          loads={loads}
          version={version}
          quranTheme={quranTheme}
          side={side}
          onLowestInk={reportLowestInk}
        />
      </EnginePageMarginTap>
      {ayahPress.press ? (
        <Fragment key={ayahPress.pressKey}>
          {renderPress?.(ayahPress.press, quranTheme, ayahPress.close)}
        </Fragment>
      ) : null}
    </VStack>
  );
};

const styles = StyleSheet.create({ window: { overflow: "hidden" } });

export default EnginePage;
