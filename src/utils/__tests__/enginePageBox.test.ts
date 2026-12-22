import { Platform } from "react-native";

import { HIZB_MAX_DROP, TOTAL_PAGES } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import { EnginePageSize, PageSide } from "@/enums/quranReader";
import { engineReaderLayout } from "@/hooks/useEngineReaderLayout";
import {
  ENGINE_PAGE_ASPECT,
  ENGINE_PAGE_FOOTER,
  engineFillFor,
  ENGINE_PAGE_HEADER,
  ENGINE_SPREAD_GUTTER,
  enginePageBox,
  enginePageFrame,
  enginePageSizeApplies,
  enginePagePlace,
  enginePlaqueBand,
  isOpeningPage,
  ordinaryFillSpacing,
  spacingSourcePage,
  outerSideOf,
  unitPages,
} from "@/utils/enginePageBox";
import { ReaderLayoutMode, SPREAD_TOP_PAD, TOTAL_SPREADS } from "@/utils/readerSpread";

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

// Each device through the pager's own composition: the reader's box is the
// window under the status bar.
const boxFor = (d: (typeof DEVICES)[number]) => {
  const { mode, isLarge } = engineReaderLayout(
    { width: d.width, height: d.height },
    { isPad: d.isPad, insets: { top: d.top, bottom: d.bottom, left: 0, right: 0 }, twoPages: true }
  );
  const place = enginePagePlace({
    mode,
    isLarge,
    frame: { width: d.width, height: d.height - d.top },
    bottomInset: d.bottom,
  });
  return { ...place, box: enginePageBox(place) };
};

afterEach(() => jest.restoreAllMocks());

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

  it.each(DEVICES)("holds the whole printed page on a large screen: $name", (d) => {
    const { mode, slotWidth, box } = boxFor(d);
    if (mode === ReaderLayoutMode.PHONE) return;
    expect(box.w * ENGINE_PAGE_ASPECT).toBeLessThanOrEqual(box.h + 1);
    // Width-bound panes use the whole slot; height-bound ones hug the page.
    expect(
      box.w === Math.floor(slotWidth) || box.w === Math.floor(box.h / ENGINE_PAGE_ASPECT)
    ).toBe(true);
  });

  it("spans the phone's width", () => {
    for (const d of DEVICES.filter((x) => Math.min(x.width, x.height) < 600)) {
      expect(boxFor(d).box.w).toBe(d.width);
    }
  });

  it("shows two pages on a sideways iPad, Duo or fold, one upright", () => {
    const modes = Object.fromEntries(DEVICES.map((d) => [d.name, boxFor(d).mode]));
    expect(modes["iPad mini landscape"]).toBe(ReaderLayoutMode.SPREAD);
    expect(modes["iPad Pro 11 landscape"]).toBe(ReaderLayoutMode.SPREAD);
    expect(modes["iPad mini portrait"]).toBe(ReaderLayoutMode.SINGLE);
    expect(modes["iPad Pro 11 portrait"]).toBe(ReaderLayoutMode.SINGLE);
    expect(modes["Pixel Fold inner portrait"]).toBe(ReaderLayoutMode.SPREAD);
    expect(modes["Pixel Fold inner landscape"]).toBe(ReaderLayoutMode.SPREAD);
    expect(modes["iPhone Duo inner"]).toBe(ReaderLayoutMode.SPREAD);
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

  it.each(DEVICES.filter((d) => boxFor(d).mode === ReaderLayoutMode.SPREAD))(
    "keeps the gutter clear between the two pages: $name",
    (d) => {
      // Each slot gives up half the gutter.
      expect(boxFor(d).slotWidth * 2 + ENGINE_SPREAD_GUTTER).toBe(d.width);
    }
  );

  it("gives each page of a 701 pt fold its whole slot", () => {
    const { box, slotWidth } = boxFor(DEVICES.find((d) => d.name === "Pixel Fold inner portrait")!);
    expect(box.w).toBe(Math.floor(slotWidth));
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

const placeOf = (d: (typeof DEVICES)[number]) => {
  const { mode, slotWidth, availHeight } = boxFor(d);
  return { mode, slotWidth, availHeight };
};
const frameFor = (d: (typeof DEVICES)[number], size: EnginePageSize) => {
  const { box, slotWidth, ...place } = boxFor(d);
  return {
    box,
    slot: Math.floor(slotWidth),
    frame: enginePageFrame({ ...place, slotWidth, size }),
  };
};
const SIZES = Object.values(EnginePageSize);
const IPADS = DEVICES.filter((d) => d.isPad);
const NOT_IPADS = DEVICES.filter((d) => !d.isPad);

describe("enginePageFrame", () => {
  it.each(DEVICES)("keeps the whole page in view under WHOLE: $name", (d) => {
    const { box, frame } = frameFor(d, EnginePageSize.WHOLE);
    expect(frame).toEqual({ view: box, shown: box });
  });

  it.each(IPADS)("LARGER makes the page as wide as its place and taller than it: $name", (d) => {
    const { box, slot, frame } = frameFor(d, EnginePageSize.LARGER);
    expect(frame.view.w).toBe(slot);
    expect(frame.view.h / frame.view.w).toBeCloseTo(ENGINE_PAGE_ASPECT, 2);
    expect(frame.shown).toEqual({ w: slot, h: box.h });
    expect(frame.view.h).toBeGreaterThan(frame.shown.h);
  });

  it("makes a sideways iPad page about a third larger, an upright one about a fifth", () => {
    const gain = (name: string) => {
      const d = DEVICES.find((x) => x.name === name)!;
      return (
        frameFor(d, EnginePageSize.LARGER).frame.view.w /
        frameFor(d, EnginePageSize.WHOLE).frame.view.w
      );
    };
    expect(gain("iPad Pro 11 landscape")).toBeCloseTo(1.3, 1);
    expect(gain("iPad mini landscape")).toBeCloseTo(1.39, 1);
    expect(gain("iPad Pro 11 portrait")).toBeCloseTo(1.2, 1);
    expect(gain("iPad mini portrait")).toBeCloseTo(1.16, 1);
  });
});

describe("enginePagePlace", () => {
  it("is half the box less the gutter in a spread, under the large screen's top padding", () => {
    const frame = { width: 1210, height: 810 };
    const place = enginePagePlace({
      mode: ReaderLayoutMode.SPREAD,
      isLarge: true,
      frame,
      bottomInset: 20,
    });
    expect(place).toMatchObject({ mode: ReaderLayoutMode.SPREAD, availHeight: 782 });
    expect(place.slotWidth * 2 + ENGINE_SPREAD_GUTTER).toBe(frame.width);
  });

  it("is the whole box on a phone, above the home bar", () => {
    const frame = { width: 430, height: 839 };
    expect(
      enginePagePlace({ mode: ReaderLayoutMode.PHONE, isLarge: false, frame, bottomInset: 34 })
    ).toEqual({ mode: ReaderLayoutMode.PHONE, slotWidth: 430, availHeight: 805 });
  });

  it.each([
    [PlatformType.IOS, 0, 791],
    [PlatformType.ANDROID, HIZB_MAX_DROP, 767],
  ] as const)("on %s keeps %s pt for the hizb plaque above the foot", (os, band, availHeight) => {
    jest.replaceProperty(Platform, "OS", os);
    const frame = { width: 430, height: 839 };
    expect(enginePlaqueBand()).toBe(band);
    expect(
      enginePagePlace({ mode: ReaderLayoutMode.PHONE, isLarge: false, frame, bottomInset: 48 })
        .availHeight
    ).toBe(availHeight);
  });
});

describe("enginePageSizeApplies", () => {
  it.each(IPADS)("offers the choice on an iPad: $name", (d) => {
    expect(enginePageSizeApplies(placeOf(d))).toBe(true);
  });

  it.each(NOT_IPADS.filter((d) => boxFor(d).mode === ReaderLayoutMode.PHONE))(
    "hides the choice on a phone, where both sizes are one: $name",
    (d) => {
      expect(enginePageSizeApplies(placeOf(d))).toBe(false);
      const whole = frameFor(d, EnginePageSize.WHOLE).frame;
      for (const size of SIZES) expect(frameFor(d, size).frame).toEqual(whole);
    }
  );

  it("hides the choice on an open fold whose pages already span their place", () => {
    const d = DEVICES.find((x) => x.name === "Pixel Fold inner portrait")!;
    expect(enginePageSizeApplies(placeOf(d))).toBe(false);
  });

  // An iPad window in Stage Manager, 1000 pt tall: the whole page is 560 pt wide.
  it.each([
    { width: 561, gain: "a point", offered: false },
    { width: 600, gain: "a fourteenth", offered: false },
    { width: 615, gain: "just under a tenth", offered: false },
    { width: 616, gain: "a tenth", offered: true },
    { width: 672, gain: "a fifth", offered: true },
  ])("a window $width pt wide gains $gain: offered $offered", ({ width, offered }) => {
    const place = {
      mode: ReaderLayoutMode.SINGLE,
      slotWidth: width,
      availHeight: 1000 - 24 - SPREAD_TOP_PAD - 20,
    };
    expect(enginePageBox(place).w).toBe(560);
    expect(enginePageSizeApplies(place)).toBe(offered);
    const larger = enginePageFrame({ ...place, size: EnginePageSize.LARGER });
    const whole = enginePageFrame({ ...place, size: EnginePageSize.WHOLE });
    if (offered) expect(larger.view.w).toBe(width);
    else expect(larger).toEqual(whole);
  });

  // A window just tall enough for a whole page of the given width.
  const placeFor = (whole: number, width: number) => ({
    mode: ReaderLayoutMode.SINGLE,
    slotWidth: width,
    availHeight: Math.ceil(whole * ENGINE_PAGE_ASPECT) + ENGINE_PAGE_HEADER + ENGINE_PAGE_FOOTER,
  });

  it.each([
    { whole: 650, width: 715, offered: true },
    { whole: 650, width: 714, offered: false },
    { whole: 700, width: 770, offered: true },
    { whole: 700, width: 769, offered: false },
  ])(
    "takes a page exactly a tenth wider and refuses one a point less: $whole to $width",
    ({ whole, width, offered }) => {
      const place = placeFor(whole, width);
      expect(enginePageBox(place).w).toBe(whole);
      expect(enginePageSizeApplies(place)).toBe(offered);
    }
  );

  // Sideways both show two pages; the fold's page nearly fills its half.
  it("offers it on a sideways Duo, not on a sideways fold whose page fills its half", () => {
    const applies = (name: string) =>
      enginePageSizeApplies(placeOf(DEVICES.find((x) => x.name === name)!));
    expect(applies("iPhone Duo inner")).toBe(true);
    expect(applies("Pixel Fold inner landscape")).toBe(false);
  });
});

describe("isOpeningPage", () => {
  it("is pages 1 and 2 only", () => {
    expect([1, 2, 3, 604].map(isOpeningPage)).toEqual([true, true, false, false]);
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

describe("outerSideOf", () => {
  // Odd pages are right pages, even pages left, on a spread as on a phone.
  it("gives odd pages the right side and even pages the left", () => {
    expect([1, 2, 3, 14].map(outerSideOf)).toEqual([
      PageSide.RIGHT,
      PageSide.LEFT,
      PageSide.RIGHT,
      PageSide.LEFT,
    ]);
  });

  it("matches the side each page takes on a spread", () => {
    for (const unit of [1, 2, 150, TOTAL_SPREADS]) {
      for (const { page, side } of unitPages(unit, true)) expect(outerSideOf(page)).toBe(side);
    }
  });
});
