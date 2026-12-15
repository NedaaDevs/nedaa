import { BOOKMARK_COLORS, isDarkPaper } from "@/constants/Quran";
import type { BookmarkColor, QuranThemeType } from "@/enums/quran";

// The tab in page units (a padded page is 357 wide): `gap` right of the
// text, then `edge` of air before the view's edge.
export const BOOKMARK_TAB = {
  pageWidth: 357,
  gap: 1.4,
  width: 4.4,
  height: 22,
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

// Where an ayah's tab stands, in view units, from its mark's centre height and
// the text column's right edge. Null where the margin is too narrow for it.
export const bookmarkTabPlace = (a: {
  cy: number;
  columnEdge: number;
  viewWidth: number;
}): BookmarkTabPlace | null => {
  const s = a.viewWidth / BOOKMARK_TAB.pageWidth;
  const x = a.columnEdge + BOOKMARK_TAB.gap * s;
  const w = BOOKMARK_TAB.width * s;
  if (s <= 0 || x + w + BOOKMARK_TAB.edge * s > a.viewWidth) return null;
  const h = BOOKMARK_TAB.height * s;
  return { x, y: a.cy - h / 2, w, h, notch: BOOKMARK_TAB.notch * s };
};

// The tab's outline in its own box: a slim band with a notch at its foot.
export const bookmarkTabPath = ({ w, h, notch }: BookmarkTabPlace): string =>
  `M0 0H${w}V${h}L${w / 2} ${h - notch}L0 ${h}Z`;

// The ribbon's colour on this paper: Night takes the lighter colour.
export const bookmarkInk = (color: BookmarkColor, quranTheme: QuranThemeType): string =>
  isDarkPaper(quranTheme) ? BOOKMARK_COLORS[color].night : BOOKMARK_COLORS[color].solid;

const alphaHex = (share: number) =>
  Math.round(share * 255)
    .toString(16)
    .padStart(2, "0");

// The wash in the medallion: the ribbon's colour, see-through, as #rrggbbaa.
export const bookmarkWash = (color: BookmarkColor, quranTheme: QuranThemeType): string =>
  `${bookmarkInk(color, quranTheme)}${alphaHex(isDarkPaper(quranTheme) ? WASH_DARK : WASH_LIGHT)}`;
