import type { Dress, DressInfo, PageInfo } from "@quran.ws/qvp-react-native";
import { use, useCallback, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useEngineRecitationWord } from "@/components/quran/engine/useEngineRecitationWord";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { printsAyah } from "@/utils/recitationFollow";
import EnginePage from "@/components/quran/engine/EnginePage";
import EnginePageRunningHead from "@/components/quran/engine/EnginePageRunningHead";
import EnginePageScroller from "@/components/quran/engine/EnginePageScroller";
import { HideAyahsContext } from "@/components/quran/engine/hide/useHideAyahs";
import type { PagePress } from "@/components/quran/engine/sheet/pagePress";
import { spaceValue } from "@/components/ui/media";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import { ReaderView } from "@/enums/quranReader";
import type { EnginePageSize, EngineScheme, PageTone } from "@/enums/quranReader";
import { legacyThemeFor, type EngineThemeColors } from "@/utils/engineTheme";
import { TOTAL_PAGES } from "@/constants/Quran";
import {
  ENGINE_SPREAD_GUTTER,
  engineFillFor,
  DEFAULT_ENGINE_PAGE_SIZE,
  enginePageFrame,
  enginePagePlace,
  enginePageScrolls,
  isOpeningPage,
  ordinaryFillSpacing,
  spacingSourcePage,
  unitPages,
} from "@/utils/enginePageBox";
import { hidePillFoot, hideStripHeight } from "@/utils/hidePill";
import { mountedPages } from "@/utils/pagerWindow";
import type { PageTapHandler } from "@/utils/readerGestures";
import {
  pagesOfSpread,
  ReaderLayoutMode,
  SPREAD_TOP_PAD,
  spreadOf,
  TOTAL_SPREADS,
  type ReaderLayout,
} from "@/utils/readerSpread";
import { useScreenReader } from "@/hooks/useScreenReader";
import { PAGE_A11Y_PART, pageA11yId, unitA11yOrder } from "@/utils/pageA11yOrder";

type EnginePagerProps = {
  page: number;
  layout: ReaderLayout;
  // The reader's own size: the window less what sits outside the reader.
  frame: { width: number; height: number };
  // How much of a page a large screen shows at once.
  pageSize?: EnginePageSize;
  pageUri: (page: number) => string;
  wordsUri: (page: number) => string;
  colors: EngineThemeColors;
  dress: Dress | null;
  version: MushafVersion;
  tone: PageTone;
  scheme: EngineScheme;
  onPageChange: (page: number) => void;
  /** Turns by a page footer's turner, which says where it lands. */
  onFooterTurn?: (page: number) => void;
  onTap?: PageTapHandler;
  onPageLoad?: (info: PageInfo) => void;
  // The saved page's dress only; a spread's facing page does not report.
  onDressChanged?: (info: DressInfo | null) => void;
  // Whether an ayah's sheet is open on a page.
  onPressOpen?: (page: number, open: boolean) => void;
  // The reader's view, which picks the ayah sheet's first list.
  view?: ReaderView;
};

export const ENGINE_PAGER_PART = { SPREAD: "engine-spread", STRIP: "engine-hide-strip" } as const;

type PressSheetModule = typeof import("@/components/quran/engine/sheet/EnginePressSheet");

// The sheet a long-press opens, required on the first press: the sheet's
// modal and audio code stay out of the pager until a reader asks for it.
const showPressSheet = (
  press: PagePress,
  pageTheme: QuranThemeType,
  close: () => void,
  reader: { onGoTo: (page: number) => void; view?: ReaderView }
): ReactNode => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sheet: PressSheetModule = require("@/components/quran/engine/sheet/EnginePressSheet");
  const { default: EnginePressSheet } = sheet;
  return (
    <EnginePressSheet
      press={press}
      quranTheme={pageTheme}
      onClose={close}
      onGoTo={reader.onGoTo}
      view={reader.view}
    />
  );
};

// Engine pages, one at a time or as facing spreads, turned by the engine's
// own swipe. The unit in hand and its neighbours stay mounted and drawn.
const EnginePager = ({
  page,
  layout,
  frame,
  pageSize = DEFAULT_ENGINE_PAGE_SIZE,
  pageUri,
  wordsUri,
  onPageChange,
  onFooterTurn,
  onTap,
  onPageLoad,
  onDressChanged,
  onPressOpen,
  view,
  ...look
}: EnginePagerProps) => {
  const insets = useSafeAreaInsets();
  // While Hide ayahs is on, a scrolling page ends above the pill's strip.
  const strip = use(HideAyahsContext)?.hiding
    ? hideStripHeight(hidePillFoot(insets.bottom, spaceValue("$inline")))
    : 0;
  // Simple's bottom bar already sits over the home indicator.
  const footInset = view === ReaderView.SIMPLE ? 0 : insets.bottom;
  const recitedWord = useEngineRecitationWord();
  const pageIndex = getEnginePageIndex();
  // Only a page that prints the word's ayah redraws as the word moves.
  const wordOn = (p: number) =>
    recitedWord && pageIndex && printsAyah(pageIndex, p, recitedWord.ayah) ? recitedWord : null;
  const isSpread = layout.mode === ReaderLayoutMode.SPREAD;
  const pageFrame = enginePageFrame({
    ...enginePagePlace({
      mode: layout.mode,
      isLarge: layout.isLarge,
      frame,
      bottomInset: footInset,
    }),
    size: pageSize,
  });
  const box = pageFrame.view;
  // A page taller than its place scrolls under its pinned header.
  const taller = enginePageScrolls(pageFrame);
  const quranTheme = legacyThemeFor({ tone: look.tone, scheme: look.scheme });

  // A spread turns a spread at a time; the page in hand stays the saved one,
  // so turning or folding the screen keeps it in view.
  const unit = isSpread ? spreadOf(page) : page;

  // Pages 1 and 2 take the first spacing one ordinary page measures in this
  // box, or the estimate until it does. Each box keeps its figure, so a
  // screen that turns back finds it.
  const boxKey = `${box.w}x${box.h}`;
  const sourcePage = spacingSourcePage(unit, isSpread);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const spacing = measured[boxKey] ?? ordinaryFillSpacing(box);
  const handleFillSpacing = useCallback(
    (next: number) => setMeasured((prev) => (boxKey in prev ? prev : { ...prev, [boxKey]: next })),
    [boxKey]
  );
  // The pages zoomed in: their unit's scroll waits while a finger pans them.
  const [zoomed, setZoomed] = useState<number[]>([]);
  const handleZoomed = useCallback(
    (p: number, on: boolean) =>
      setZoomed((prev) => {
        if (on === prev.includes(p)) return prev;
        return on ? [...prev, p] : prev.filter((other) => other !== p);
      }),
    []
  );
  const total = isSpread ? TOTAL_SPREADS : TOTAL_PAGES;
  // The page that measures stays mounted while the opening pages are in hand.
  const sourceUnit = isSpread ? spreadOf(sourcePage) : sourcePage;
  const nearby = mountedPages(unit, total);
  const units = nearby.includes(sourceUnit) ? nearby : [...nearby, sourceUnit];
  const turnTo = useCallback(
    (by: number, to: (page: number) => void) => {
      const next = Math.min(total, Math.max(1, unit + by));
      if (next === unit) return;
      to(isSpread ? pagesOfSpread(next)[0] : next);
    },
    [unit, total, isSpread]
  );
  const turn = useCallback((by: number) => turnTo(by, onPageChange), [turnTo, onPageChange]);
  const footerTurn = useCallback(
    (by: number) => turnTo(by, onFooterTurn ?? onPageChange),
    [turnTo, onFooterTurn, onPageChange]
  );
  const screenReader = useScreenReader();
  // A jump from the sheet turns to the page that prints the ayah.
  const renderPress = (press: PagePress, pageTheme: QuranThemeType, close: () => void) =>
    showPressSheet(press, pageTheme, close, { onGoTo: onPageChange, view });

  return (
    <View style={[styles.fill, { backgroundColor: look.colors.paperColor }]}>
      {units.map((u) => {
        const current = u === unit;
        const placed = unitPages(u, isSpread);
        // The opening pages show their centred lines whole and do not scroll.
        const scrolls = taller && !placed.every(({ page: p }) => isOpeningPage(p));
        // A zoomed page holds the scroll and its spread's swipes.
        const unitZoomed = placed.some(({ page: p }) => zoomed.includes(p));
        const row = isSpread ? styles.spread : styles.single;
        const pages = placed.map(({ page: p, side }) => (
          <EnginePage
            key={p}
            page={p}
            pageUri={pageUri(p)}
            wordsUri={wordsUri(p)}
            box={box}
            shown={scrolls ? box : pageFrame.shown}
            head={!scrolls}
            fill={engineFillFor(p, spacing)}
            side={side}
            onFillSpacing={p === sourcePage ? handleFillSpacing : undefined}
            onSwipe={current ? turn : undefined}
            onTurn={current ? footerTurn : undefined}
            onTap={current ? onTap : undefined}
            renderPress={renderPress}
            onPressOpen={onPressOpen}
            active={current}
            recitedWord={wordOn(p)}
            onPageLoad={onPageLoad}
            onDressChanged={p === page ? onDressChanged : undefined}
            onZoomed={handleZoomed}
            spreadZoomed={unitZoomed}
            {...look}
          />
        ));
        return (
          <View
            key={`${layout.mode}-${u}`}
            testID={isSpread ? `${ENGINE_PAGER_PART.SPREAD}-${u}` : undefined}
            style={[
              StyleSheet.absoluteFill,
              !scrolls && row,
              layout.isLarge && (scrolls ? styles.largeScrolling : styles.large),
              !current && styles.hidden,
            ]}
            pointerEvents={current ? "auto" : "none"}
            experimental_accessibilityOrder={
              screenReader
                ? unitA11yOrder(
                    placed.map(({ page: p }) => p),
                    scrolls
                  )
                : undefined
            }
            accessibilityElementsHidden={!current}
            importantForAccessibility={current ? "auto" : "no-hide-descendants"}>
            {scrolls ? (
              <>
                <View style={row}>
                  {placed.map(({ page: p }) => (
                    <EnginePageRunningHead
                      key={p}
                      page={p}
                      version={look.version}
                      quranTheme={quranTheme}
                      width={box.w}
                      onTap={current ? onTap : undefined}
                      onSwipe={current ? turn : undefined}
                      zoomed={unitZoomed}
                      nativeID={pageA11yId(p, PAGE_A11Y_PART.HEAD)}
                    />
                  ))}
                </View>
                <EnginePageScroller
                  current={current}
                  locked={unitZoomed}
                  footRoom={strip > 0 ? 0 : footInset}>
                  <View style={row}>{pages}</View>
                </EnginePageScroller>
                {strip > 0 ? (
                  <View testID={ENGINE_PAGER_PART.STRIP} style={{ height: strip }} />
                ) : null}
              </>
            ) : (
              pages
            )}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { opacity: 0 },
  single: { alignItems: "center" },
  // Pinned LTR, so row-reverse puts the earlier page right in every language.
  spread: {
    direction: "ltr",
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: ENGINE_SPREAD_GUTTER,
  },
  large: { justifyContent: "center", paddingTop: SPREAD_TOP_PAD },
  largeScrolling: { paddingTop: SPREAD_TOP_PAD },
});

export default EnginePager;
