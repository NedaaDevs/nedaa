import { BOOKMARK_COLORS } from "@/constants/Quran";
import { BookmarkColor, QuranTheme } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import {
  BOOKMARK_TAB,
  bookmarkInk,
  bookmarkTabPath,
  bookmarkTabPlace,
  bookmarkWash,
  bookmarkWashOpacity,
} from "@/utils/bookmarkMarker";
import { contrast, over } from "@/utils/colourContrast";
import { engineThemeFor } from "@/utils/engineTheme";

describe("bookmarkTabPlace", () => {
  it("stands the tab right of the text column, centred on the mark", () => {
    const place = bookmarkTabPlace({ cy: 100, columnEdge: 345, viewWidth: 357 });
    expect(place).not.toBeNull();
    expect(place?.x).toBeCloseTo(345 + BOOKMARK_TAB.gap);
    expect(place?.w).toBeCloseTo(BOOKMARK_TAB.w);
    expect(place?.y).toBeCloseTo(100 - BOOKMARK_TAB.h / 2);
  });

  it("grows with the page view", () => {
    const place = bookmarkTabPlace({ cy: 0, columnEdge: 690, viewWidth: 714 });
    expect(place?.h).toBeCloseTo(BOOKMARK_TAB.h * 2);
  });

  it("gives no place where the margin is too narrow", () => {
    expect(bookmarkTabPlace({ cy: 100, columnEdge: 352, viewWidth: 357 })).toBeNull();
    expect(bookmarkTabPlace({ cy: 100, columnEdge: 0, viewWidth: 0 })).toBeNull();
  });
});

describe("bookmarkTabPath", () => {
  it("draws a band notched at its foot", () => {
    expect(bookmarkTabPath({ x: 0, y: 0, w: 4, h: 20, notch: 3 })).toBe("M0 0H4V20L2 17L0 20Z");
  });

  it("draws it at its place", () => {
    expect(bookmarkTabPath({ x: 10, y: 30, w: 4, h: 20, notch: 3 })).toBe(
      "M10 30H14V50L12 47L10 50Z"
    );
  });
});

describe("bookmark colours on a paper", () => {
  it("takes the ribbon's own colour on light papers and its night colour on Night", () => {
    expect(bookmarkInk(BookmarkColor.BRASS, QuranTheme.NEDAA_LIGHT)).toBe(
      BOOKMARK_COLORS[BookmarkColor.BRASS].solid
    );
    expect(bookmarkInk(BookmarkColor.BRASS, QuranTheme.NEDAA_DARK)).toBe("#CDA555");
  });

  it("washes the medallion with the ribbon's colour, see-through", () => {
    expect(bookmarkWash(BookmarkColor.GARNET, QuranTheme.NEDAA_LIGHT)).toBe("#9E3B4E3d");
    expect(bookmarkWash(BookmarkColor.GARNET, QuranTheme.NEDAA_DARK)).toBe("#C864784d");
  });

  it("gives the wash's opacity as the share its colour holds", () => {
    for (const paper of [QuranTheme.NEDAA_LIGHT, QuranTheme.NEDAA_DARK]) {
      const alpha = Math.round(bookmarkWashOpacity(paper) * 255);
      expect(bookmarkWash(BookmarkColor.GARNET, paper).slice(-2)).toBe(alpha.toString(16));
    }
  });

  // The wash lies over the numeral too, so both sides of the ratio take it.
  it.each([
    [QuranTheme.NEDAA_LIGHT, PageTone.NEDAA, EngineScheme.LIGHT],
    [QuranTheme.LIGHT, PageTone.WHITE, EngineScheme.LIGHT],
    [QuranTheme.SEPIA, PageTone.SEPIA, EngineScheme.LIGHT],
    [QuranTheme.NEDAA_DARK, PageTone.NEDAA, EngineScheme.DARK],
  ])("keeps the numeral at 6.4:1 or more on %s", (paper, tone, scheme) => {
    const { paperColor, defaultInk } = engineThemeFor({ tone, scheme, paper });
    for (const color of Object.values(BookmarkColor)) {
      const wash = bookmarkWash(color, paper);
      expect(contrast(over(wash, defaultInk), over(wash, paperColor))).toBeGreaterThanOrEqual(6.4);
    }
  });
});
