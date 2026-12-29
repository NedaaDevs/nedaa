import type { Dress, DressInfo, PageInfo } from "@quran.ws/qvp-react-native";
import { memo, useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useRecitedWordOn } from "@/components/quran/engine/useEngineRecitationWord";
import EnginePage from "@/components/quran/engine/EnginePage";
import EnginePageRunningHead from "@/components/quran/engine/EnginePageRunningHead";
import { useTextAnchor } from "@/components/quran/engine/PageTextSizeContext";
import EnginePageScroller from "@/components/quran/engine/EnginePageScroller";
import EnginePageSurround from "@/components/quran/engine/EnginePageSurround";
import PageSpine from "@/components/quran/engine/PageSpine";
import PageTrack from "@/components/quran/engine/PageTrack";
import { useHideStrip } from "@/components/quran/engine/hide/useHideStrip";
import type { AyahJump } from "@/components/quran/engine/sheet/pagePress";
import { showPressSheet } from "@/components/quran/engine/sheet/showPressSheet";
import type { MushafVersion } from "@/enums/quran";
import type { EnginePageSize, EngineScheme, PageTone, ReaderView } from "@/enums/quranReader";
import { legacyThemeFor, type EngineThemeColors } from "@/utils/engineTheme";
import { QURAN_THEME_COLORS, TOTAL_PAGES } from "@/constants/Quran";
import {
  ENGINE_PAGE_HEADER,
  ENGINE_SPREAD_GUTTER,
  engineFillFor,
  enginePageFrame,
  enginePagePlace,
  enginePageScrolls,
  enginePlaqueBand,
  isOpeningPage,
  ordinaryFillSpacing,
  spacingSourcePage,
  unitPages,
} from "@/utils/enginePageBox";
import { anchorOffset } from "@/utils/textAnchor";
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
  pageSize: EnginePageSize;
  pageUri: (page: number) => string;
  wordsUri: (page: number) => string;
  colors: EngineThemeColors;
  dress: Dress | null;
  version: MushafVersion;
  tone: PageTone;
  scheme: EngineScheme;
  onPageChange: (page: number) => void;
  /** The page came by a jump, not a turn, so it shows at once. */
  jumped?: boolean;
  // A similar ayah's Go to; without it, the pager turns to the ayah's page.
  onAyahJump?: (jump: AyahJump) => void;
  /** Turns by a page footer's turner, which says where it lands. */
  onFooterTurn?: (page: number) => void;
  onTap?: PageTapHandler;
  // The saved page's load only; its neighbours load out of sight.
  onPageLoad?: (info: PageInfo) => void;
  // The saved page's dress only; a spread's facing page does not report.
  onDressChanged?: (info: DressInfo | null) => void;
  // Whether an ayah's sheet is open on a page.
  onPressOpen?: (page: number, open: boolean) => void;
  // The reader's view, which picks the ayah sheet's first list.
  view?: ReaderView;
};

export const ENGINE_PAGER_PART = { SPREAD: "engine-spread", STRIP: "engine-hide-strip" } as const;

// A page that scrolls starts this far down the screen, under its pinned header.
const SCROLL_TOP = SPREAD_TOP_PAD + ENGINE_PAGE_HEADER;

// Engine pages, one at a time or as facing spreads, turned by the engine's
// own swipe. The unit in hand and its neighbours stay mounted and drawn.
const EnginePager = ({
  page,
  layout,
  frame,
  pageSize,
  pageUri,
  wordsUri,
  onPageChange,
  jumped = false,
  onAyahJump = (jump) => onPageChange(jump.page),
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
  const strip = useHideStrip();
  const wordOn = useRecitedWordOn();
  const isSpread = layout.mode === ReaderLayoutMode.SPREAD;
  const pageFrame = enginePageFrame({
    ...enginePagePlace({
      mode: layout.mode,
      isLarge: layout.isLarge,
      frame,
      bottomInset: insets.bottom,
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
  // The word a pinch was on goes back to where it was on the screen.
  const { anchor, release, hidden } = useTextAnchor(page);
  const [openAt, setOpenAt] = useState<{ unit: number; y: number } | null>(null);
  // Used once: a later turn back opens the page at its top.
  if (openAt && openAt.unit !== unit) setOpenAt(null);

  return (
    // Units count pages or spreads, so a new layout starts a new track.
    <PageTrack
      key={layout.mode}
      unit={unit}
      total={total}
      jumped={jumped}
      width={frame.width}
      extra={sourceUnit}
      gapColor={QURAN_THEME_COLORS[quranTheme].canvasOuter}
      zoomed={zoomed.length > 0}
      onTurn={(u) => onPageChange(isSpread ? pagesOfSpread(u)[0] : u)}>
      {(u, current) => {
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
            renderPress={(press, pageTheme, close) =>
              showPressSheet(press, pageTheme, close, { onGoTo: onAyahJump, view })
            }
            onPressOpen={onPressOpen}
            active={current}
            recitedWord={wordOn(p)}
            footerInset={insets.bottom}
            plaqueBand={enginePlaqueBand()}
            onPageLoad={p === page ? onPageLoad : undefined}
            onDressChanged={p === page ? onDressChanged : undefined}
            onZoomed={handleZoomed}
            spreadZoomed={unitZoomed}
            anchorWord={scrolls && anchor?.page === p ? anchor : null}
            onAnchorLine={(_, line) => {
              if (anchor) setOpenAt({ unit: u, y: anchorOffset(line, anchor.y - SCROLL_TOP) });
              release();
            }}
            {...look}
          />
        ));
        const surround = (
          <EnginePageSurround unit={u} onSwipe={current ? turn : undefined} zoomed={unitZoomed} />
        );
        return (
          <View
            testID={isSpread ? `${ENGINE_PAGER_PART.SPREAD}-${u}` : undefined}
            // Kept a native view of its own: folding it away as the page becomes
            // the one in hand would rebuild it under the finger.
            collapsable={false}
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: look.colors.paperColor },
              !scrolls && row,
              layout.isLarge && (scrolls ? styles.largeScrolling : styles.large),
            ]}
            experimental_accessibilityOrder={
              screenReader
                ? unitA11yOrder(
                    placed.map(({ page: p }) => p),
                    scrolls
                  )
                : undefined
            }>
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
                  locked={unitZoomed}
                  openAt={openAt?.unit === u ? openAt : null}
                  footRoom={strip > 0 ? 0 : insets.bottom}>
                  <View style={[row, current && hidden]}>
                    {surround}
                    {pages}
                  </View>
                </EnginePageScroller>
                {strip > 0 ? (
                  <View testID={ENGINE_PAGER_PART.STRIP} style={{ height: strip }} />
                ) : null}
              </>
            ) : (
              <>
                {surround}
                {pages}
              </>
            )}
            {isSpread ? null : <PageSpine page={u} quranTheme={quranTheme} />}
          </View>
        );
      }}
    </PageTrack>
  );
};

const styles = StyleSheet.create({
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

// Same props, as while only the bars change, redraw no page.
export default memo(EnginePager);
