import { PageSide } from "@/enums/quranReader";
import { ReaderLayoutMode, SPREAD_TOP_PAD, pagesOfSpread } from "@/utils/readerSpread";

// Height over width of a printed engine page at its own line spacing.
export const ENGINE_PAGE_ASPECT = 550 / 345;

// The running header: one line of surah and juz names, no rule.
export const ENGINE_PAGE_HEADER = 22;

// The size of the names' glyphs inside that line.
export const ENGINE_PAGE_HEADER_GLYPH = 15;

// The gap between the two pages of a spread: about one line of text from
// ink to ink, so facing lines do not read on across it.
export const ENGINE_SPREAD_GUTTER = 24;

// The page-number band: 8 pt padding over PageNumber's 24 pt holder.
export const ENGINE_PAGE_FOOTER = 32;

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

export type PagePlace = { mode: ReaderLayoutMode; slotWidth: number; availHeight: number };

// One page's place in the reader's own box: the whole width, or half of it
// less the gutter in a spread, under a large screen's top padding.
export const enginePagePlace = (a: {
  mode: ReaderLayoutMode;
  isLarge: boolean;
  frame: { width: number; height: number };
  bottomInset: number;
}): PagePlace => ({
  mode: a.mode,
  slotWidth:
    a.mode === ReaderLayoutMode.SPREAD ? (a.frame.width - ENGINE_SPREAD_GUTTER) / 2 : a.frame.width,
  availHeight: a.frame.height - (a.isLarge ? SPREAD_TOP_PAD : 0) - a.bottomInset,
});

// Spacing that fills a box with an ordinary page; 1 when height-bound.
// The engine's own figure replaces it once an ordinary page is laid out.
export const ordinaryFillSpacing = (box: EnginePageBox): number => {
  const printedHeight = Math.min(box.w, box.h / ENGINE_PAGE_ASPECT) * ENGINE_PAGE_ASPECT;
  return printedHeight > 0 ? Math.max(1, box.h / printedHeight) : 1;
};

export type EngineFill = { fillHeight: true } | { fillHeight: false; lineSpacing: number };

// The first page that fills its box; pages 1 and 2 hold only a few lines.
const FIRST_FILL_PAGE = 3;

// Pages 1 and 2 would drift apart if filled, so they take an ordinary
// page's spacing and sit centred.
export const engineFillFor = (page: number, ordinarySpacing: number): EngineFill =>
  page < FIRST_FILL_PAGE
    ? { fillHeight: false, lineSpacing: ordinarySpacing }
    : { fillHeight: true };

export type PlacedPage = { page: number; side: PageSide };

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
