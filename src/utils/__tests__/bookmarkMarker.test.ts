import { BOOKMARK_COLORS } from "@/constants/Quran";
import { ENGINE_PAGE_UNITS } from "@/constants/QuranEngine";
import { BookmarkColor, QuranTheme } from "@/enums/quran";
import { EnginePageSize, EngineScheme, PageSide, PageTone } from "@/enums/quranReader";
import {
  BOOKMARK_TAB,
  bookmarkInk,
  bookmarkTabPath,
  bookmarkTabPlace,
  bookmarkWash,
  bookmarkWashOpacity,
} from "@/utils/bookmarkMarker";
import { contrast, over } from "@/utils/colourContrast";
import {
  ENGINE_INK_INSET,
  ENGINE_PAGE_ASPECT,
  enginePageFrame,
  enginePagePlace,
} from "@/utils/enginePageBox";
import { engineThemeFor } from "@/utils/engineTheme";
import { ReaderLayoutMode } from "@/utils/readerSpread";

describe("bookmarkTabPlace", () => {
  const ink = { left: 12, right: 345 };

  it("stands the tab right of the text on a page alone, centred on the mark", () => {
    const place = bookmarkTabPlace({ cy: 100, ink, viewWidth: 357, side: PageSide.SINGLE });
    expect(place).not.toBeNull();
    expect(place?.x).toBeCloseTo(345 + BOOKMARK_TAB.gap);
    expect(place?.w).toBeCloseTo(BOOKMARK_TAB.w);
    expect(place?.y).toBeCloseTo(100 - BOOKMARK_TAB.h / 2);
  });

  it("stands it in each spread page's outer margin, never the spine", () => {
    const right = bookmarkTabPlace({ cy: 0, ink, viewWidth: 357, side: PageSide.RIGHT });
    const left = bookmarkTabPlace({ cy: 0, ink, viewWidth: 357, side: PageSide.LEFT });
    expect(right?.x).toBeCloseTo(345 + BOOKMARK_TAB.gap);
    expect(left?.x).toBeCloseTo(12 - BOOKMARK_TAB.gap - BOOKMARK_TAB.w);
  });

  it("grows with the page view", () => {
    const wide = { left: 24, right: 690 };
    const place = bookmarkTabPlace({ cy: 0, ink: wide, viewWidth: 714, side: PageSide.SINGLE });
    expect(place?.h).toBeCloseTo(BOOKMARK_TAB.h * 2);
  });

  it("gives no place where the outer margin is too narrow", () => {
    const tight = { left: 2, right: 352 };
    expect(
      bookmarkTabPlace({ cy: 100, ink: tight, viewWidth: 357, side: PageSide.SINGLE })
    ).toBeNull();
    expect(
      bookmarkTabPlace({ cy: 100, ink: tight, viewWidth: 357, side: PageSide.LEFT })
    ).toBeNull();
    const none = { left: 0, right: 0 };
    expect(
      bookmarkTabPlace({ cy: 100, ink: none, viewWidth: 0, side: PageSide.SINGLE })
    ).toBeNull();
  });

  // Each page view as the reader sizes it, with the printed page fitted and
  // centred in it and its ink inset by the page's own side margin.
  const SCREENS = [
    ["iPhone", ReaderLayoutMode.PHONE, { width: 402, height: 874 }, [PageSide.SINGLE]],
    ["iPad portrait", ReaderLayoutMode.SINGLE, { width: 834, height: 1210 }, [PageSide.SINGLE]],
    ["Duo inner, narrow", ReaderLayoutMode.SINGLE, { width: 626, height: 951 }, [PageSide.SINGLE]],
    ["Duo inner", ReaderLayoutMode.SINGLE, { width: 669, height: 951 }, [PageSide.SINGLE]],
    [
      "iPad spread",
      ReaderLayoutMode.SPREAD,
      { width: 1210, height: 834 },
      [PageSide.RIGHT, PageSide.LEFT],
    ],
  ] as const;
  const cases = SCREENS.flatMap(([name, mode, frame, sides]) =>
    sides.flatMap((side) =>
      Object.values(EnginePageSize).map((size) => ({ name, mode, frame, side, size }))
    )
  );

  it.each(cases)(
    "hangs the tab inside the page view and outside the ink: $name, $side, $size",
    ({ mode, frame, side, size }) => {
      const place = enginePagePlace({
        mode,
        isLarge: mode !== ReaderLayoutMode.PHONE,
        frame,
        bottomInset: 20,
      });
      const { view } = enginePageFrame({ ...place, size });
      const printed = Math.min(view.w, view.h / ENGINE_PAGE_ASPECT);
      const inset = printed * ENGINE_INK_INSET;
      const pageInk = {
        left: (view.w - printed) / 2 + inset,
        right: (view.w + printed) / 2 - inset,
      };

      const tab = bookmarkTabPlace({ cy: view.h / 2, ink: pageInk, viewWidth: view.w, side });
      if (!tab) throw new Error("no tab");
      expect(tab.x).toBeGreaterThanOrEqual(0);
      expect(tab.x + tab.w).toBeLessThanOrEqual(view.w);
      if (side === PageSide.LEFT) expect(tab.x + tab.w).toBeLessThanOrEqual(pageInk.left);
      else expect(tab.x).toBeGreaterThanOrEqual(pageInk.right);
    }
  );

  // Engine page 293 on a 402-wide iPhone, its ink measured on a capture.
  const P293 = { viewWidth: 402, ink: { left: 8.3, right: 385.3 } };

  it.each([PageSide.SINGLE, PageSide.LEFT])(
    "fits the tab beside a real engine page's ink: %s side",
    (side) => {
      const tab = bookmarkTabPlace({ cy: 100, ...P293, side });
      if (!tab) throw new Error("no tab");
      expect(tab.x).toBeGreaterThanOrEqual(0);
      expect(tab.x + tab.w).toBeLessThanOrEqual(P293.viewWidth);
      if (side === PageSide.LEFT) expect(tab.x + tab.w).toBeLessThan(P293.ink.left);
      else expect(tab.x).toBeGreaterThan(P293.ink.right);
    }
  );

  it("needs its gap, width and edge of margin, and no more", () => {
    const room = BOOKMARK_TAB.gap + BOOKMARK_TAB.w + BOOKMARK_TAB.edge;
    const at = (margin: number) =>
      bookmarkTabPlace({
        cy: 100,
        ink: { left: 20, right: ENGINE_PAGE_UNITS - margin },
        viewWidth: ENGINE_PAGE_UNITS,
        side: PageSide.SINGLE,
      });
    expect(room).toBeCloseTo(6);
    expect(at(room + 0.01)).not.toBeNull();
    expect(at(room - 0.01)).toBeNull();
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
