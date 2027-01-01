import { EngineMushaf } from "@/enums/quranReader";
import { TOTAL_PAGES } from "@/constants/Quran";
import { FINE_LIFT_PT } from "@/constants/QuranEngine";
import { MushafVersion } from "@/enums/quran";
import { fixtureAtlas } from "@/test-helpers/engineAtlasMock";
import { pageIndexFromAtlas, storedPageOf, type PageIndex } from "@/utils/mushafAddress";
import {
  isFineDrag,
  isJump,
  juzStep,
  landedPage,
  pageX,
  scrubbedPage,
  stepPage,
  surahStep,
} from "@/utils/pageScrub";

// 603 page gaps on a 603 pt track: one page per point.
const WIDTH = TOTAL_PAGES - 1;

// Surah 1 on page 1, surah 2 from page 2, surah 3 from page 50,
// surah 4 from page 77.
const index: PageIndex = {
  mushaf: EngineMushaf.MADINAH_1441,
  pageOf: (surah, ayah) => (ayah === 1 ? ([0, 1, 2, 50, 77][surah] ?? null) : null),
  firstAyahOn: () => null,
  ayahsOn: () => [],
};

describe("scrubbedPage", () => {
  it("moves on from where the thumb was, whatever point the finger lands on", () => {
    expect(scrubbedPage(42, 300, 300, WIDTH, false)).toBe(42);
  });

  it("goes forward as the finger moves left, since page 1 sits at the right", () => {
    expect(scrubbedPage(42, 300, 290, WIDTH, false)).toBe(52);
    expect(scrubbedPage(42, 300, 310, WIDTH, false)).toBe(32);
  });

  it("moves a quarter as far in a fine drag", () => {
    expect(scrubbedPage(42, 300, 260, WIDTH, true)).toBe(52);
  });

  it("stops at the first and the last page", () => {
    expect(scrubbedPage(42, 300, 600, WIDTH, false)).toBe(1);
    expect(scrubbedPage(42, 300, -600, WIDTH, false)).toBe(TOTAL_PAGES);
  });
});

describe("isFineDrag", () => {
  it("is fine once the finger rises far enough above where it landed", () => {
    expect(isFineDrag(100, 100 - FINE_LIFT_PT)).toBe(true);
    expect(isFineDrag(100, 100 - FINE_LIFT_PT + 1)).toBe(false);
    expect(isFineDrag(100, 100 + FINE_LIFT_PT)).toBe(false);
  });
});

describe("pageX", () => {
  it("puts page 1 at the right end and the last page at the left", () => {
    expect(pageX(1, WIDTH)).toBe(WIDTH);
    expect(pageX(TOTAL_PAGES, WIDTH)).toBe(0);
  });
});

// A phone, a Duo's inner screen and a tablet, in pt of track.
const WIDTHS = [280, 603, 1024];
// From page 1's point: the page under any point of the track.
const pageAt = (x: number, width: number) => scrubbedPage(1, width, x, width, false);

describe("the track and the page, there and back", () => {
  it.each(WIDTHS)("puts every page back on its own point on a %i pt track", (width) => {
    for (const page of [1, 2, 300, TOTAL_PAGES - 1, TOTAL_PAGES]) {
      expect(pageAt(pageX(page, width), width)).toBeCloseTo(page, 6);
    }
  });

  it.each(WIDTHS)("puts every point back on its own page on a %i pt track", (width) => {
    for (const x of [0, 1, width / 3, width / 2, width - 1, width]) {
      expect(pageX(pageAt(x, width), width)).toBeCloseTo(x, 6);
    }
  });

  it.each(WIDTHS)("lands at both ends on a %i pt track", (width) => {
    expect(landedPage(pageAt(width, width), false)).toBe(1);
    expect(landedPage(pageAt(0, width), false)).toBe(TOTAL_PAGES);
  });

  it.each(WIDTHS)("lands a spread back on itself on a %i pt track", (width) => {
    for (const page of [1, 2, 3, 300, 301, TOTAL_PAGES - 1, TOTAL_PAGES]) {
      const first = landedPage(page, true);
      expect(landedPage(pageAt(pageX(first, width), width), true)).toBe(first);
      expect(landedPage(pageAt(pageX(page, width), width), true)).toBe(first);
    }
  });
});

describe("landedPage", () => {
  it("lands on the nearest whole page", () => {
    expect(landedPage(41.6, false)).toBe(42);
  });

  it("lands on a spread's first page in a spread", () => {
    expect(landedPage(43, true)).toBe(43);
    expect(landedPage(44, true)).toBe(43);
  });
});

describe("stepPage", () => {
  it("steps one page, or one spread", () => {
    expect(stepPage(42, 1, false)).toBe(43);
    expect(stepPage(43, 1, true)).toBe(45);
    expect(stepPage(43, -1, true)).toBe(41);
  });

  it("steps nowhere past either end", () => {
    expect(stepPage(1, -1, false)).toBeNull();
    expect(stepPage(TOTAL_PAGES, 1, false)).toBeNull();
  });
});

describe("isJump", () => {
  it.each([
    ["one page on", 42, 43, false, false],
    ["one page back", 42, 41, false, false],
    ["two pages on", 42, 44, false, true],
    // Page 42 shares a spread with 41: back one spread lands on 39.
    ["one spread back from a spread's second page", 42, 39, true, false],
    ["one spread on from a spread's second page", 42, 43, true, false],
    ["two spreads back", 42, 37, true, true],
  ])("calls %s a jump: %s", (_case, from, to, spread, jump) => {
    expect(isJump(from, to, spread)).toBe(jump);
  });
});

describe("juzStep", () => {
  it("goes to the next juz's first page, or back to the start of this one", () => {
    expect(juzStep(30, 1)).toBe(42);
    expect(juzStep(30, -1)).toBe(22);
    expect(juzStep(22, -1)).toBe(1);
  });

  it("has nowhere to go past the first or the last juz", () => {
    expect(juzStep(1, -1)).toBeNull();
    expect(juzStep(590, 1)).toBeNull();
  });
});

describe("surahStep", () => {
  it("goes to the next surah's first page, or back to the start of this one", () => {
    expect(surahStep(index, 60, 1)).toBe(77);
    expect(surahStep(index, 60, -1)).toBe(50);
    expect(surahStep(index, 50, -1)).toBe(2);
  });

  // The text view counts V1's own pages; every surah starts on the same page
  // number there as in the engine, so one step serves both.
  it("lands on V1's own start pages from every V1 page", () => {
    const atlas = pageIndexFromAtlas(fixtureAtlas);
    const starts = fixtureAtlas.surahs.map(({ n }) =>
      storedPageOf(atlas, { surah: n, ayah: 1 }, MushafVersion.V1)!
    );
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      expect(surahStep(atlas, page, 1)).toBe(starts.find((s) => s > page) ?? null);
      expect(surahStep(atlas, page, -1)).toBe(starts.findLast((s) => s < page) ?? null);
    }
  });
});
