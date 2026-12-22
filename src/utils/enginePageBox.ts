import { Platform } from "react-native";

import { HIZB_MAX_DROP, LINES_PER_PAGE, PAGE_HEAD_LINE } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import { EnginePageSize, PageSide } from "@/enums/quranReader";
import { ReaderLayoutMode, SPREAD_TOP_PAD, pagesOfSpread } from "@/utils/readerSpread";

// Height over width of a printed engine page at its own line spacing.
export const ENGINE_PAGE_ASPECT = 550 / 345;

// The running header: one line of surah and juz names, no rule.
export const ENGINE_PAGE_HEADER = PAGE_HEAD_LINE;

// The gap between the two pages of a spread: wide enough that facing lines
// do not read on across it.
export const ENGINE_SPREAD_GUTTER = 32;

// The page-number band: 8 pt padding over PageNumber's 24 pt holder.
export const ENGINE_PAGE_FOOTER = 32;

// Room a page keeps above the bottom inset for the hizb plaque's lower part.
// Android's inset is its navigation bar, which would cover the plaque; on iOS
// the plaque hangs into the home indicator's room. Every page keeps it, so
// the text is one size from page to page.
export const enginePlaqueBand = (): number =>
  Platform.OS === PlatformType.ANDROID ? HIZB_MAX_DROP : 0;

export type EnginePageBox = { w: number; h: number };

// The page view between header and page number. Phones span the screen;
// larger screens hug the printed shape so spread pages meet at the gutter.
export const enginePageBox = (a: PagePlace): EnginePageBox => {
  const h = Math.max(0, a.availHeight - ENGINE_PAGE_HEADER - ENGINE_PAGE_FOOTER);
  const slot = Math.floor(a.slotWidth);
  const w =
    a.mode === ReaderLayoutMode.PHONE ? slot : Math.min(slot, Math.floor(h / ENGINE_PAGE_ASPECT));
  return { w, h };
};

// The larger page is at least a tenth wider than the whole one: about one
// step of type size, the least a reader sees at a glance. Under that, the
// whole page is the only size. A percent, so the test runs on whole points
// and a page exactly a tenth wider is admitted.
export const ENGINE_LARGER_MIN_GAIN_PERCENT = 110;
const PERCENT = 100;

export type EnginePageFrame = {
  // The engine view's own size.
  view: EnginePageBox;
  // The part of the screen the page shows through; a taller view scrolls in it.
  shown: EnginePageBox;
};

export type PagePlace = { mode: ReaderLayoutMode; slotWidth: number; availHeight: number };

// One page's place in the reader's own box: the whole width, or half of it
// less the gutter in a spread, under a large screen's top padding and above
// the plaque's band.
export const enginePagePlace = (a: {
  mode: ReaderLayoutMode;
  isLarge: boolean;
  frame: { width: number; height: number };
  bottomInset: number;
}): PagePlace => ({
  mode: a.mode,
  slotWidth:
    a.mode === ReaderLayoutMode.SPREAD ? (a.frame.width - ENGINE_SPREAD_GUTTER) / 2 : a.frame.width,
  availHeight:
    a.frame.height - (a.isLarge ? SPREAD_TOP_PAD : 0) - a.bottomInset - enginePlaqueBand(),
});

// The engine scales a printed page as one piece, so a page wider than the
// whole page in view is also taller than the screen.
export const enginePageFrame = (a: PagePlace & { size: EnginePageSize }): EnginePageFrame => {
  const box = enginePageBox(a);
  const slot = Math.floor(a.slotWidth);
  const whole: EnginePageFrame = { view: box, shown: box };
  if (box.w <= 0 || slot * PERCENT < box.w * ENGINE_LARGER_MIN_GAIN_PERCENT) return whole;
  switch (a.size) {
    case EnginePageSize.WHOLE:
      return whole;
    case EnginePageSize.LARGER:
      return {
        view: { w: slot, h: Math.ceil(slot * ENGINE_PAGE_ASPECT) },
        shown: { w: slot, h: box.h },
      };
    default: {
      const unhandled: never = a.size;
      throw new Error(`unhandled page size: ${String(unhandled)}`);
    }
  }
};

// The height per line of a printed page fitted whole into a box, at the
// printed spacing: the engine scales the page as one piece.
export const engineLineHeight = (box: EnginePageBox): number =>
  Math.min(box.w * ENGINE_PAGE_ASPECT, box.h) / LINES_PER_PAGE;

// The smallest line a whole page may show by default: that of a full-width
// page on a 360 pt phone, the narrowest common phone width.
export const ENGINE_MIN_LINE_HEIGHT = 38;

// The page size a reader gets until they choose one: the whole page wherever
// its lines are no smaller than a phone's, the larger page elsewhere.
export const defaultEnginePageSize = (a: PagePlace): EnginePageSize =>
  engineLineHeight(enginePageBox(a)) >= ENGINE_MIN_LINE_HEIGHT
    ? EnginePageSize.WHOLE
    : EnginePageSize.LARGER;

// True where a page is taller than its place on the screen, so it scrolls.
export const enginePageScrolls = ({ view, shown }: EnginePageFrame): boolean => view.h > shown.h;

// True where the larger page differs from the whole one: not on a phone, nor
// on a screen whose page already spans its place or comes close to it.
export const enginePageSizeApplies = (a: PagePlace): boolean =>
  enginePageScrolls(enginePageFrame({ ...a, size: EnginePageSize.LARGER }));

// Spacing that fills a box with an ordinary page; 1 when height-bound.
// The engine's own figure replaces it once an ordinary page is laid out.
export const ordinaryFillSpacing = (box: EnginePageBox): number => {
  const printedHeight = Math.min(box.w, box.h / ENGINE_PAGE_ASPECT) * ENGINE_PAGE_ASPECT;
  return printedHeight > 0 ? Math.max(1, box.h / printedHeight) : 1;
};

export type EngineFill = { fillHeight: true } | { fillHeight: false; lineSpacing: number };

// The first page that fills its box; pages 1 and 2 hold only a few lines.
const FIRST_FILL_PAGE = 3;

// Pages 1 and 2: a few centred lines, shown whole at every page size.
export const isOpeningPage = (page: number): boolean => page < FIRST_FILL_PAGE;

// Pages 1 and 2 would drift apart if filled, so they take an ordinary
// page's spacing and sit centred.
export const engineFillFor = (page: number, ordinarySpacing: number): EngineFill =>
  isOpeningPage(page) ? { fillHeight: false, lineSpacing: ordinarySpacing } : { fillHeight: true };

export type PlacedPage = { page: number; side: PageSide };

// A page's outer side as a printed mushaf binds it: odd pages are right pages.
export const outerSideOf = (page: number) => (page % 2 === 1 ? PageSide.RIGHT : PageSide.LEFT);

// The pages a unit shows: one page, or a spread with the odd page on the right.
export const unitPages = (unit: number, spread: boolean): PlacedPage[] =>
  spread
    ? pagesOfSpread(unit).map((page, i) => ({
        page,
        side: i === 0 ? PageSide.RIGHT : PageSide.LEFT,
      }))
    : [{ page: unit, side: PageSide.SINGLE }];

// The one page whose measured spacing pages 1 and 2 take: the first page of
// the unit in hand that fills, or page 3 while the opening pages are in hand.
export const spacingSourcePage = (unit: number, spread: boolean): number =>
  Math.max(FIRST_FILL_PAGE, unitPages(unit, spread)[0].page);

// The page's own side margin as a share of its width, for the header.
export const ENGINE_INK_INSET = 0.05;
