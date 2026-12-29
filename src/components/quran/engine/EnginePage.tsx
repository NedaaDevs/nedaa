import {
  QvpPageView,
  type Dress,
  type DressInfo,
  type PageInfo,
  type QvpPageViewHandle,
  type Zoom,
} from "@quran.ws/qvp-react-native";
import { use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  type ViewInstance,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import { VStack } from "@/components/ui/vstack";
import { logQuranDrawError, QuranDrawError } from "@/utils/quranLogging";
import EngineAyahElements from "@/components/quran/engine/EngineAyahElements";
import EngineAyahMarks from "@/components/quran/engine/EngineAyahMarks";
import EnginePageRunningHead from "@/components/quran/engine/EnginePageRunningHead";
import EnginePageHolder from "@/components/quran/engine/EnginePageHolder";
import BodySwipe from "@/components/quran/engine/BodySwipe";
import EnginePageMarginTap from "@/components/quran/engine/EnginePageMarginTap";
import { BarsArrivingContext } from "@/components/quran/engine/chrome/barsArriving";
import { PAGE_SCROLLS, PageInkContext, inkAt } from "@/components/quran/engine/hide/pageInk";
import { usePageHide } from "@/components/quran/engine/hide/usePageHide";
import type { PagePress } from "@/components/quran/engine/sheet/pagePress";
import { PressedSheet } from "@/components/quran/engine/sheet/pressHost";
import { useAyahPress } from "@/components/quran/engine/sheet/useAyahPress";
import { useAyahElements } from "@/components/quran/engine/useAyahElements";
import { PageTextSizeContext } from "@/components/quran/engine/PageTextSizeContext";
import { useLandingShift } from "@/components/quran/engine/useLandingShift";
import {
  useLargeTextReport,
  type PageLine,
  type PageWord,
} from "@/components/quran/engine/useLargeTextReport";
import { textAnchorUnder } from "@/components/quran/engine/textAnchorUnder";
import { usePageLastWords } from "@/components/quran/engine/usePageLastWords";
import { useEngineTajweed } from "@/components/quran/engine/useEngineTajweed";
import { pageBookmarksLabel, usePageBookmarks } from "@/components/quran/engine/usePageBookmarks";
import { pageTapId, usePageBodyTap } from "@/components/quran/engine/usePageTap";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { ENGINE_HIGHLIGHT_MODE } from "@/constants/QuranEngine";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import type { EngineScheme, PageSide, PageTone } from "@/enums/quranReader";
import { useRecitation } from "@/hooks/useRecitation";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenReader } from "@/hooks/useScreenReader";
import { useQuranStore } from "@/stores/quran";
import { getEnginePageIndex, surahForPage } from "@/services/quran-engine/engineAtlas";
import { useQuranReaderStore } from "@/stores/quranReader";
import { holdBandUnderInk } from "@/stores/recitedWordBand";
import { type EngineFill, type EnginePageBox } from "@/utils/enginePageBox";
import { measureInWindow } from "@/utils/measureInWindow";
import { AppLogger } from "@/utils/appLogger";
import { PAGE_TAP_PART, type PageTapHandler } from "@/utils/readerGestures";
import { legacyThemeFor, type EngineThemeColors } from "@/utils/engineTheme";
import { isZoomedIn } from "@/utils/engineZoom";
import { LARGE_TEXT_TOP } from "@/utils/largeSlots";
import { landingBand } from "@/utils/engineHighlights";
import { similarMarkInkFor } from "@/utils/engineTajweed";
import { wordHidden } from "@/utils/hideAyahs";
import { juzForPage } from "@/utils/juz";
import type { AyahRef } from "@/utils/mushafAddress";
import { recitationBand, type RecitedWord } from "@/utils/recitationFollow";
import { recitedInkFor } from "@/utils/recitedWordStyle";
import { localizedSurahName } from "@/utils/surahName";
import { PAGE_A11Y_PART, pageA11yId, pageA11yOrder } from "@/utils/pageA11yOrder";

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
  footerInset?: number;
  // Room kept above that inset for the hizb plaque.
  plaqueBand?: number;
  side: PageSide;
  // The spacing that fills this box, measured on an ordinary page.
  onFillSpacing?: (spacing: number) => void;
  onSwipe?: (pages: number) => void;
  /** Turns by the footer's turner under a screen reader. */
  onTurn?: (pages: number) => void;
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
  // The recited word, given only to a page that prints its ayah.
  recitedWord?: RecitedWord | null;
  // How far the number band rises into the empty foot of the page view.
  footLift?: number;
  // An ayah a jump lands on, and where its line's distance below the page's
  // first line is reported once the page is laid out.
  landingAyah?: AyahRef | null;
  onLandingShift?: (shift: number | null) => void;
  // At a larger text size: the page's full height, and its recited line.
  onContentHeight?: (page: number, height: number) => void;
  onRecitedLine?: (page: number, line: PageLine) => void;
  // The word the page opens on after a size change, and where its line is.
  anchorWord?: PageWord | null;
  onAnchorLine?: (page: number, line: PageLine) => void;
};

export const ENGINE_PAGE_WINDOW = "engine-page-window";
export const ENGINE_PAGE_READER = "engine-page-reader";
export const ENGINE_PAGE_TURNER = "engine-page-turner";

// A screen reader's swipe up turns to the next page, as UIKit's adjustable does.
const TURN_ACTION = { increment: 1, decrement: -1 } as const;
type TurnAction = keyof typeof TURN_ACTION;
const TURN_ACTIONS = Object.keys(TURN_ACTION).map((name) => ({ name }));
const isTurnAction = (name: string): name is TurnAction => Object.hasOwn(TURN_ACTION, name);
export const ENGINE_PAGE_FOOT = "engine-page-foot";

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
  footerInset,
  plaqueBand,
  side,
  onFillSpacing,
  onSwipe,
  onTurn,
  onPageLoad,
  onTap,
  onDressChanged,
  onZoomed,
  spreadZoomed = false,
  renderPress,
  onPressOpen,
  active = true,
  recitedWord = null,
  footLift = 0,
  landingAyah = null,
  onLandingShift,
  onContentHeight,
  onRecitedLine,
  anchorWord,
  onAnchorLine,
}: EnginePageProps) => {
  const viewRef = useRef<QvpPageViewHandle>(null);
  const [viewHeight, setViewHeight] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [loadedPage, setLoadedPage] = useState<number | null>(null);
  // Counts the engine's loads: a view mounted again loads the same page anew.
  const [loads, setLoads] = useState(0);

  const textSize = use(PageTextSizeContext);
  const reportStep = textSize?.report;
  const touch = textSize?.touch;
  const larger = textSize !== null && textSize.step > 0;
  // A larger page keeps its own header and still scrolls.
  const fits = head && !larger;

  // The last line's lowest ink in window points, for the Hide ayahs row.
  const reportInk = use(PageInkContext);
  const readerRef = useRef<ViewInstance>(null);
  // Ink measured after the page left or began to scroll is not reported.
  const inkLive = useRef(false);
  // Each read is numbered: a measure that lands after a newer read is dropped.
  const inkRead = useRef(0);
  const reportLowestInk = (lowestInk: number | null) => {
    const read = ++inkRead.current;
    if (!reportInk || !fits) return;
    if (lowestInk === null) return reportInk(page, null);
    void measureInWindow(readerRef.current).then((box) => {
      if (!inkLive.current || read !== inkRead.current) return;
      reportInk(page, box ? inkAt(box.y + lowestInk) : null);
    });
  };
  useEffect(() => {
    inkLive.current = fits;
    if (!fits) reportInk?.(page, PAGE_SCROLLS);
    return () => {
      inkLive.current = false;
      reportInk?.(page, null);
    };
  }, [reportInk, page, fits]);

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
  const handleZoom = useCallback(
    (e: Pick<Zoom, "zoom" | "step">) => {
      setZoom(e.zoom);
      if (reportStep) reportStep(page, e.step);
      else onZoomed?.(page, isZoomedIn(e.zoom));
    },
    [onZoomed, page, reportStep]
  );
  // Either page of a zoomed spread keeps its bands' drags for the pan.
  const bandsZoomed = !textSize && (isZoomedIn(zoom) || spreadZoomed);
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
  // While the page hides words, a tap on its text shows the next one.
  const reveal = hide.nextWord;
  const bodyTap = usePageBodyTap(
    reveal
      ? (touch) => {
          if (!meantForBars(touch?.downAt)) reveal();
        }
      : onTap
  );
  const ayahPress = useAyahPress({
    page,
    viewRef,
    quranTheme,
    enabled: opens,
    active,
    hidden: hide.ayahHidden,
    arriving: () => meantForBars(bodyTap.lastDownAt()),
    onFingers: touch && ((fingers) => touch(page, textAnchorUnder(viewRef.current, page, fingers))),
  });
  // A screen reader reads the page ayah by ayah, and turns it at its number.
  const screenReader = useScreenReader();
  const elements = useAyahElements({
    viewRef,
    page,
    loadedPage,
    loads,
    width: box.w,
    height: box.h,
    zoom,
    enabled: screenReader,
  });
  const onTurnAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    const { actionName } = nativeEvent;
    if (isTurnAction(actionName)) onTurn?.(TURN_ACTION[actionName]);
  };
  const tajweed = useEngineTajweed({ page, viewRef, loadedPage, tone, scheme });
  useLandingShift({ viewRef, page, loadedPage, ayah: landingAyah, onShift: onLandingShift });
  // A page that fails to load has no line for a landing to wait on.
  const onLandingError =
    landingAyah && onLandingShift
      ? () => {
          logQuranDrawError(QuranDrawError.ENGINE, page, {
            surah: landingAyah.surah,
            ayah: landingAyah.ayah,
          });
          onLandingShift(null);
        }
      : undefined;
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
  const wordLook = useQuranReaderStore((s) => s.recitedWordLook);
  const lastWords = usePageLastWords({ page, viewRef, loadedPage, wanted: recitedWord != null });
  // An ayah still under bars gets no verse band around them.
  const unhidden = (ayah: AyahRef | null) => (ayah && !hide.ayahHidden(ayah) ? ayah : null);
  const shownPlaying = unhidden(playing);
  const recited =
    index &&
    recitationBand({
      playing: shownPlaying,
      page,
      index,
      colour: wash,
      // Larger text takes longer to draw than the glide lasts.
      still: still || larger,
      word: recitedWord,
      lastWords,
      isWordHidden: ({ ayah, index }) => wordHidden(hide.state, { ...ayah, word: index }),
      wordMark: {
        look: wordLook,
        ink: recitedInkFor({ tone, scheme }),
        tajweed: tajweed.drawn,
      },
    });
  useLargeTextReport({
    viewRef,
    page,
    ready: loadedPage === page && larger === isZoomedIn(zoom),
    layoutKey: `${box.w}x${box.h}@${zoom}#${loads}`,
    recited: recitedWord ?? (shownPlaying ? { ayah: shownPlaying, index: 1 } : null),
    anchor: anchorWord,
    onContentHeight,
    onRecitedLine,
    onAnchorLine,
  });
  // The ayah a jump landed on, marked while the reader keeps it.
  const landed = unhidden(useQuranStore((s) => s.flashAyah));
  const landing = index && landingBand({ landed, page, index, colour: wash, still });
  // The recitation's band sits under the pressed ayah's.
  const bands = [...ayahPress.bands, landing, recited].filter((b) => b != null);
  // The player sheet's note on a coloured word reads what the page draws.
  const bandUnderInk = recited?.style?.mode === ENGINE_HIGHLIGHT_MODE.BOTH;
  useEffect(() => (bandUnderInk ? holdBandUnderInk() : undefined), [bandUnderInk]);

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

  // Without a screen reader's ayah elements, the page is one element that
  // wraps the engine's view: that native view is a plain UIView and has no
  // setter for RN's accessibility action events. It also stands in when the
  // elements could not be read, and takes their place in the page's order.
  const whole = !elements.length;
  const pageView = (
    <View
      ref={readerRef}
      testID={ENGINE_PAGE_READER}
      nativeID={whole ? pageA11yId(page, PAGE_A11Y_PART.AYAHS) : undefined}
      style={{ width: box.w, height: box.h, alignSelf: "center" }}
      accessible={whole}
      accessibilityRole={whole ? "image" : undefined}
      accessibilityLabel={whole ? label : undefined}
      accessibilityActions={whole ? ayahPress.accessibilityActions : undefined}
      accessibilityHint={whole ? ayahPress.accessibilityHint : undefined}
      onAccessibilityAction={whole ? ayahPress.onAccessibilityAction : undefined}>
      <BodySwipe page={page} onSwipe={onSwipe} zoomed={bandsZoomed}>
        <View
          testID={pageTapId(page, PAGE_TAP_PART.BODY)}
          style={{ width: box.w, height: box.h }}
          {...bodyTap.touches}>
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
              // A zoom moves the ink from under a screen reader's elements.
              zoomEnabled={!screenReader}
              zoomStep={textSize?.step}
              padTop={textSize && textSize.step > 0 ? LARGE_TEXT_TOP : undefined}
              onPageLoad={handleLoad}
              onError={
                onLandingError ??
                (() => logQuranDrawError(QuranDrawError.ENGINE, page, landingAyah ?? undefined))
              }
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
      </BodySwipe>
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
      <EngineAyahElements
        elements={elements}
        onOpen={opens ? ayahPress.open : undefined}
        nativeID={pageA11yId(page, PAGE_A11Y_PART.AYAHS)}
        covered={hide.covered}
        ayahHidden={hide.ayahHidden}
        onNextWord={hide.nextWord}
      />
    </View>
  );

  // The part of the box above the window, in a box taller than its window.
  const above = Math.max(0, (box.h - shown.h) / 2);

  return (
    <VStack
      nativeID={pageA11yId(page, PAGE_A11Y_PART.PAGE)}
      experimental_accessibilityOrder={screenReader ? pageA11yOrder(page, head) : undefined}
      style={{ width: shown.w, backgroundColor: colors.paperColor }}>
      {head && (
        <EnginePageRunningHead
          page={page}
          version={version}
          quranTheme={quranTheme}
          width={shown.w}
          onTap={onTap}
          onSwipe={onSwipe}
          zoomed={bandsZoomed}
          nativeID={pageA11yId(page, PAGE_A11Y_PART.HEAD)}
        />
      )}
      {above > 0 ? (
        <View testID={ENGINE_PAGE_WINDOW} style={[styles.window, { height: shown.h }]}>
          <View style={{ marginTop: -above }}>{pageView}</View>
        </View>
      ) : (
        pageView
      )}
      <View testID={ENGINE_PAGE_FOOT} style={{ marginTop: footLift > 0 ? -footLift : 0 }}>
        <EnginePageMarginTap
          page={page}
          part={PAGE_TAP_PART.FOOT}
          onTap={onTap}
          onSwipe={onSwipe}
          zoomed={bandsZoomed}>
          <View
            testID={ENGINE_PAGE_TURNER}
            nativeID={pageA11yId(page, PAGE_A11Y_PART.TURNER)}
            accessible={screenReader}
            accessibilityRole={screenReader ? "adjustable" : undefined}
            accessibilityLabel={screenReader ? label : undefined}
            accessibilityActions={screenReader && onTurn ? TURN_ACTIONS : undefined}
            onAccessibilityAction={screenReader ? onTurnAction : undefined}>
            <EnginePageHolder
              viewRef={viewRef}
              page={page}
              // The lifted band keeps the hizb plaque as far from the ink.
              viewHeight={Math.max(0, viewHeight - above - footLift)}
              zoom={zoom}
              loadedPage={loadedPage}
              loads={loads}
              version={version}
              quranTheme={quranTheme}
              side={side}
              onLowestInk={reportLowestInk}
              bottomInset={footerInset}
              plaqueBand={plaqueBand}
            />
          </View>
        </EnginePageMarginTap>
      </View>
      {ayahPress.press && ayahPress.pressKey !== undefined && renderPress ? (
        <PressedSheet
          key={ayahPress.pressKey}
          n={ayahPress.pressKey}
          press={ayahPress.press}
          quranTheme={quranTheme}
          side={side}
          onClose={ayahPress.close}
          render={renderPress}
        />
      ) : null}
    </VStack>
  );
};

const styles = StyleSheet.create({ window: { overflow: "hidden" } });

export default EnginePage;
