import { TOTAL_PAGES } from "@/constants/Quran";
import { engineReaderLayout } from "@/hooks/useEngineReaderLayout";
import {
  ENGINE_PAGE_ASPECT,
  ENGINE_PAGE_FOOTER,
  engineFillFor,
  ENGINE_PAGE_HEADER,
  ENGINE_SPREAD_GUTTER,
  enginePageBox,
  ordinaryFillSpacing,
  spacingSourcePage,
  unitPages,
} from "@/utils/enginePageBox";
import { ReaderLayoutMode, SPREAD_GUTTER, TOTAL_SPREADS } from "@/utils/readerSpread";

// Real window sizes in pt/dp, with the safe-area insets around the reader.
const DEVICES = [
  { name: "iPhone SE", width: 375, height: 667, top: 20, bottom: 0, isPad: false },
  { name: "iPhone 17 Pro", width: 402, height: 874, top: 62, bottom: 34, isPad: false },
  { name: "iPhone 17 Pro Max", width: 440, height: 956, top: 62, bottom: 34, isPad: false },
  { name: "iPhone Duo outer", width: 466, height: 678, top: 47, bottom: 21, isPad: false },
  { name: "iPhone Duo inner", width: 951, height: 669, top: 24, bottom: 20, isPad: false },
  { name: "iPad mini portrait", width: 744, height: 1133, top: 24, bottom: 20, isPad: true },
  { name: "iPad mini landscape", width: 1133, height: 744, top: 24, bottom: 20, isPad: true },
  { name: "iPad Pro 11 portrait", width: 834, height: 1210, top: 24, bottom: 20, isPad: true },
  { name: "iPad Pro 11 landscape", width: 1210, height: 834, top: 24, bottom: 20, isPad: true },
  { name: "Pixel Fold inner portrait", width: 701, height: 841, top: 24, bottom: 0, isPad: false },
  { name: "Pixel Fold inner landscape", width: 841, height: 701, top: 24, bottom: 0, isPad: false },
] as const;

const boxFor = (d: (typeof DEVICES)[number]) => {
  const { mode } = engineReaderLayout({ width: d.width, height: d.height }, d.isPad);
  const slotWidth =
    mode === ReaderLayoutMode.SPREAD ? (d.width - ENGINE_SPREAD_GUTTER) / 2 : d.width;
  const availHeight = d.height - d.top - d.bottom;
  return { mode, slotWidth, availHeight, box: enginePageBox({ mode, slotWidth, availHeight }) };
};

// The height an ordinary page takes in its view: the engine fits it to the
// width (or the height, when the view is short), then opens the spacing.
const filledHeight = (box: { w: number; h: number }) =>
  Math.min(box.w, box.h / ENGINE_PAGE_ASPECT) * ENGINE_PAGE_ASPECT * ordinaryFillSpacing(box);

describe("enginePageBox", () => {
  it.each(DEVICES)("leaves the page the height between the two bands: $name", (d) => {
    const { availHeight, box } = boxFor(d);
    expect(box.h).toBe(availHeight - ENGINE_PAGE_HEADER - ENGINE_PAGE_FOOTER);
  });

  it.each(DEVICES)("is never wider than its slot: $name", (d) => {
    const { slotWidth, box } = boxFor(d);
    expect(box.w).toBeLessThanOrEqual(slotWidth);
    expect(box.w).toBeGreaterThan(0);
  });

  it.each(DEVICES)("fills the height with an ordinary page: $name", (d) => {
    const { box } = boxFor(d);
    expect(Math.abs(filledHeight(box) - box.h)).toBeLessThanOrEqual(1);
  });

  it.each(DEVICES)("holds the whole printed page on a large screen: $name", (d) => {
    const { mode, slotWidth, box } = boxFor(d);
    if (mode === ReaderLayoutMode.PHONE) return;
    expect(box.w * ENGINE_PAGE_ASPECT).toBeLessThanOrEqual(box.h + 1);
    // Width-bound panes use the whole slot; height-bound ones hug the page.
    expect(
      box.w === Math.floor(slotWidth) || box.w === Math.floor(box.h / ENGINE_PAGE_ASPECT)
    ).toBe(true);
  });

  it("spans the phone's width, as today's page does", () => {
    for (const d of DEVICES.filter((x) => Math.min(x.width, x.height) < 600)) {
      expect(boxFor(d).box.w).toBe(d.width);
    }
  });

  it("shows two pages on a sideways iPad, one on a sideways Duo or fold", () => {
    const modes = Object.fromEntries(DEVICES.map((d) => [d.name, boxFor(d).mode]));
    expect(modes["iPad mini landscape"]).toBe(ReaderLayoutMode.SPREAD);
    expect(modes["iPad Pro 11 landscape"]).toBe(ReaderLayoutMode.SPREAD);
    expect(modes["iPad mini portrait"]).toBe(ReaderLayoutMode.SINGLE);
    expect(modes["iPad Pro 11 portrait"]).toBe(ReaderLayoutMode.SINGLE);
    expect(modes["Pixel Fold inner portrait"]).toBe(ReaderLayoutMode.SPREAD);
    expect(modes["Pixel Fold inner landscape"]).toBe(ReaderLayoutMode.SINGLE);
    expect(modes["iPhone Duo inner"]).toBe(ReaderLayoutMode.SINGLE);
    expect(modes["iPhone Duo outer"]).toBe(ReaderLayoutMode.PHONE);
    expect(modes["iPhone 17 Pro"]).toBe(ReaderLayoutMode.PHONE);
  });

  it("gives each page of a sideways iPad mini the full height", () => {
    const d = DEVICES.find((x) => x.name === "iPad mini landscape")!;
    const { availHeight, box } = boxFor(d);
    expect(box.h).toBe(availHeight - ENGINE_PAGE_HEADER - ENGINE_PAGE_FOOTER);
    expect(box.w).toBe(Math.floor(box.h / ENGINE_PAGE_ASPECT));
  });

  it("fits two pages and the gutter across a spread", () => {
    for (const d of DEVICES) {
      const { mode, box } = boxFor(d);
      if (mode === ReaderLayoutMode.SPREAD) {
        expect(box.w * 2 + ENGINE_SPREAD_GUTTER).toBeLessThanOrEqual(d.width);
      }
    }
  });

  it("leaves 24 pt between spread pages; today's reader keeps its 10", () => {
    expect(ENGINE_SPREAD_GUTTER).toBe(24);
    expect(SPREAD_GUTTER).toBe(10);
  });

  // The same window laid out with today's 10 pt gutter.
  const boxAtTodayGutter = (d: (typeof DEVICES)[number]) => {
    const { mode, availHeight } = boxFor(d);
    return enginePageBox({ mode, slotWidth: (d.width - SPREAD_GUTTER) / 2, availHeight });
  };

  it.each(DEVICES.filter((d) => d.isPad && d.width > d.height))(
    "keeps the page size of a height-bound iPad spread: $name",
    (d) => {
      expect(boxFor(d).mode).toBe(ReaderLayoutMode.SPREAD);
      expect(boxFor(d).box).toEqual(boxAtTodayGutter(d));
    }
  );

  it("narrows each page of the width-bound open fold by 7 pt", () => {
    const d = DEVICES.find((x) => x.name === "Pixel Fold inner portrait")!;
    const { box } = boxFor(d);
    expect(boxAtTodayGutter(d).w - box.w).toBe(7);
    expect(box.h).toBe(boxAtTodayGutter(d).h);
  });

  it("opens an ordinary page about a seventh on a 440×956 phone", () => {
    const d = DEVICES.find((x) => x.name === "iPhone 17 Pro Max")!;
    expect(ordinaryFillSpacing(boxFor(d).box)).toBeCloseTo(1.15, 2);
  });

  it("leaves a height-bound page at its printed spacing", () => {
    const d = DEVICES.find((x) => x.name === "iPhone SE")!;
    expect(ordinaryFillSpacing(boxFor(d).box)).toBe(1);
  });
});

describe("engineFillFor", () => {
  it("fills the height on every page from 3 to 604", () => {
    for (let page = 3; page <= TOTAL_PAGES; page++) {
      expect(engineFillFor(page, 1.13)).toEqual({ fillHeight: true });
    }
  });

  it("gives pages 1 and 2 an ordinary page's spacing instead of filling", () => {
    expect(engineFillFor(1, 1.13)).toEqual({ fillHeight: false, lineSpacing: 1.13 });
    expect(engineFillFor(2, 1.07)).toEqual({ fillHeight: false, lineSpacing: 1.07 });
  });
});

describe("unitPages", () => {
  it("shows a phone or single unit as its one page", () => {
    expect(unitPages(262, false)).toEqual([{ page: 262, side: "single" }]);
  });

  it("puts the odd page on the right of every spread, each page once", () => {
    const seen: number[] = [];
    for (let unit = 1; unit <= TOTAL_SPREADS; unit++) {
      for (const { page, side } of unitPages(unit, true)) {
        expect(side).toBe(page % 2 === 1 ? "right" : "left");
        seen.push(page);
      }
    }
    expect(seen).toEqual(Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1));
  });
});

describe("spacingSourcePage", () => {
  it("is the first page of the unit when it fills", () => {
    expect(spacingSourcePage(262, false)).toBe(262);
    expect(spacingSourcePage(2, true)).toBe(3);
    expect(spacingSourcePage(302, true)).toBe(603);
  });

  it("is page 3 while the opening pages are in hand", () => {
    expect(spacingSourcePage(1, false)).toBe(3);
    expect(spacingSourcePage(2, false)).toBe(3);
    expect(spacingSourcePage(1, true)).toBe(3);
  });
});
