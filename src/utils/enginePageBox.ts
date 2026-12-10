import { ReaderLayoutMode, pagesOfSpread } from "@/utils/readerSpread";

// Height over width of a printed engine page at its own line spacing.
export const ENGINE_PAGE_ASPECT = 550 / 345;

// Today's running header: 4 pt padding and a 30 pt ligature line, plus a
// 6 pt gap and a 1 pt rule on phones (PageHeader).
const HEADER_LINE = 34;
const HEADER_RULE = 7;
export const enginePageHeader = (mode: ReaderLayoutMode): number =>
  mode === ReaderLayoutMode.PHONE ? HEADER_LINE + HEADER_RULE : HEADER_LINE;

// Today's cartouche: 8 pt padding over a 24 pt holder (PageNumber).
export const ENGINE_PAGE_FOOTER = 32;

export type EnginePageBox = { w: number; h: number };

// Where a page sits: alone, or as the right or left leaf of a spread.
export type PageSide = "single" | "right" | "left";

// The page view between header and page number. Phones span the screen;
// larger screens hug the printed shape so spread pages meet at the gutter.
export const enginePageBox = (a: {
  mode: ReaderLayoutMode;
  slotWidth: number;
  availHeight: number;
}): EnginePageBox => {
  const h = Math.max(0, a.availHeight - enginePageHeader(a.mode) - ENGINE_PAGE_FOOTER);
  const slot = Math.floor(a.slotWidth);
  const w =
    a.mode === ReaderLayoutMode.PHONE ? slot : Math.min(slot, Math.floor(h / ENGINE_PAGE_ASPECT));
  return { w, h };
};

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
    ? pagesOfSpread(unit).map((page, i) => ({ page, side: i === 0 ? "right" : "left" }))
    : [{ page: unit, side: "single" }];

// The one page whose measured spacing pages 1 and 2 take: the first page of
// the unit in hand that fills, or page 3 while the opening pages are in hand.
export const spacingSourcePage = (unit: number, spread: boolean): number =>
  Math.max(FIRST_FILL_PAGE, unitPages(unit, spread)[0].page);
