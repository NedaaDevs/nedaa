import { BOOKMARK_COLORS, isDarkPaper } from "@/constants/Quran";
import { ENGINE_PAGE_UNITS } from "@/constants/QuranEngine";
import type { BookmarkColor, QuranThemeType } from "@/enums/quran";
import { PageSide } from "@/enums/quranReader";

// The tab in page units: `gap` off the text in the outer margin, then `edge`
// of air before the view's edge.
export const BOOKMARK_TAB = {
  gap: 1.4,
  w: 4.4,
  h: 22,
  notch: 3.2,
  edge: 0.2,
} as const;

// The wash fills this share of the medallion's radius.
export const BOOKMARK_WASH_RADIUS = 0.86;

// The wash's opacity over the medallion: the page ink keeps 6.4:1 or more
// against the washed paper on every paper and colour.
const WASH_LIGHT = 0.24;
const WASH_DARK = 0.3;

export type BookmarkTabPlace = { x: number; y: number; w: number; h: number; notch: number };

// The text's ink across the page view, in view units.
export type InkSpan = { left: number; right: number };

// Where an ayah's tab stands in the page's outer margin, at its mark's line:
// left of the ink on a spread's left page, else right. Null where too narrow.
export const bookmarkTabPlace = (a: {
  cy: number;
  ink: InkSpan;
  viewWidth: number;
  side: PageSide;
}): BookmarkTabPlace | null => {
  const s = a.viewWidth / ENGINE_PAGE_UNITS;
  if (s <= 0) return null;
  const w = BOOKMARK_TAB.w * s;
  const gap = BOOKMARK_TAB.gap * s;
  const edge = BOOKMARK_TAB.edge * s;
  const left = a.side === PageSide.LEFT;
  const x = left ? a.ink.left - gap - w : a.ink.right + gap;
  if (left ? x - edge < 0 : x + w + edge > a.viewWidth) return null;
  const h = BOOKMARK_TAB.h * s;
  return { x, y: a.cy - h / 2, w, h, notch: BOOKMARK_TAB.notch * s };
};

// The tab's outline at its place: a slim band with a notch at its foot.
export const bookmarkTabPath = ({ x, y, w, h, notch }: BookmarkTabPlace): string =>
  `M${x} ${y}H${x + w}V${y + h}L${x + w / 2} ${y + h - notch}L${x} ${y + h}Z`;

// The ribbon's colour on this paper: Night takes the lighter colour.
export const bookmarkInk = (color: BookmarkColor, quranTheme: QuranThemeType): string =>
  isDarkPaper(quranTheme) ? BOOKMARK_COLORS[color].night : BOOKMARK_COLORS[color].solid;

// The wash's opacity on this paper, on the 8-bit steps a colour can hold.
export const bookmarkWashOpacity = (quranTheme: QuranThemeType): number =>
  Math.round((isDarkPaper(quranTheme) ? WASH_DARK : WASH_LIGHT) * 255) / 255;

const alphaHex = (opacity: number) =>
  Math.round(opacity * 255)
    .toString(16)
    .padStart(2, "0");

// The wash in the medallion: the ribbon's colour, see-through, as #rrggbbaa.
export const bookmarkWash = (color: BookmarkColor, quranTheme: QuranThemeType): string =>
  `${bookmarkInk(color, quranTheme)}${alphaHex(bookmarkWashOpacity(quranTheme))}`;
