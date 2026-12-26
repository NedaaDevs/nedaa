import { getEngineAyahsIn, getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import {
  ORNATE_LINE,
  SHARE_RUN_MAX,
  advanceRun,
  bandClip,
  groupAyahs,
  nextLineHeight,
  placeBand,
  runEndMax,
  runPages,
  runCards,
  splitRows,
  startRun,
} from "@/utils/ornateShareCard";

const index = getEnginePageIndex();
const ayahsIn = getEngineAyahsIn();

describe("the run of ayahs", () => {
  it("may reach the longest run", () => {
    expect(runEndMax(2, 255, ayahsIn)).toBe(255 + SHARE_RUN_MAX - 1);
  });

  it("stops at its surah's last ayah", () => {
    expect(runEndMax(2, 285, ayahsIn)).toBe(286);
    expect(runEndMax(108, 1, ayahsIn)).toBe(3);
  });

  it("is one ayah when the atlas is not there", () => {
    expect(runEndMax(2, 255, null)).toBe(255);
  });
});

describe("the pages a run is read from", () => {
  it("is one page for ayahs of one page", () => {
    expect(runPages(index, 112, 1, 4)).toEqual([604]);
  });

  it("lists each page once, in order", () => {
    expect(runPages(index, 2, 252, 258)).toEqual([41, 42, 43]);
  });

  it("is null when an ayah has no page", () => {
    expect(runPages(index, 2, 286, 287)).toBeNull();
  });
});

describe("the band's clip", () => {
  const PAGE = 345;
  // Header boxes the engine states, with the band it draws there, both in page units.
  const drawn = [
    {
      name: "Al-Fatiha, on a decorated page",
      header: { surah: 1, x0: 65.7, y0: 132.9, x1: 279.5, y1: 161.4 },
      art: { x0: 10.2, y0: 127.1, x1: 334.9, y1: 166.9 },
    },
    {
      name: "Al-Baqarah, on a decorated page",
      header: { surah: 2, x0: 65.3, y0: 132.7, x1: 279.1, y1: 161.6 },
      art: { x0: 9.9, y0: 127.1, x1: 334.7, y1: 166.9 },
    },
    {
      name: "An-Nisa",
      header: { surah: 4, x0: 4.4, y0: 7.5, x1: 334.4, y1: 43.8 },
      art: { x0: 6.5, y0: 5.6, x1: 331.2, y1: 45.4 },
    },
    {
      name: "Al-Ikhlas",
      header: { surah: 112, x0: 9.6, y0: 5.8, x1: 332.0, y1: 42.2 },
      art: { x0: 8.9, y0: 3.9, x1: 333.7, y1: 43.8 },
    },
    {
      name: "Al-Qamar, whose title sits furthest from the band's middle",
      header: { surah: 54, x0: 5.2, y0: 328.5, x1: 334.4, y1: 365.2 },
      art: { x0: 8.7, y0: 326.8, x1: 333.5, y1: 366.6 },
    },
  ];

  it.each(drawn)("holds the whole band of $name, and little more", ({ header, art }) => {
    const clip = bandClip([header], header.surah, PAGE);
    if (!clip) throw new Error("no clip");
    const left = clip.left * PAGE;
    const top = clip.top * PAGE;
    const right = left + clip.width * PAGE;
    const bottom = top + clip.height * PAGE;
    // The hairline round the art is under a third of a unit from the window's edge.
    const slack = 0.31;
    expect(left).toBeLessThanOrEqual(art.x0);
    expect(right).toBeGreaterThanOrEqual(art.x1);
    expect(top).toBeLessThanOrEqual(art.y0 + slack);
    expect(bottom).toBeGreaterThanOrEqual(art.y1 - slack);
    // Room for a box that sits a little off the band.
    expect(right - left).toBeLessThan(art.x1 - art.x0 + 4);
    expect(bottom - top).toBeLessThan(art.y1 - art.y0 + 1);
  });

  it("scales with the page's width in the view", () => {
    const { header } = drawn[3];
    const twice = {
      surah: 112,
      x0: header.x0 * 2,
      y0: header.y0 * 2,
      x1: header.x1 * 2,
      y1: header.y1 * 2,
    };
    const clip = bandClip([header], 112, PAGE);
    const large = bandClip([{ ...header, surah: 111 }, twice], 112, PAGE * 2);
    expect(large?.top).toBeCloseTo(clip?.top ?? NaN);
    expect(large?.height).toBeCloseTo(clip?.height ?? NaN);
  });

  it("is null when the page has no header of the surah", () => {
    const { header } = drawn[3];
    expect(bandClip([header], 37, PAGE)).toBeNull();
    expect(bandClip([{ ...header, y1: header.y0 }], 112, PAGE)).toBeNull();
    expect(bandClip([header], 112, 0)).toBeNull();
  });

  it("scales the page until the band is as wide as the card's text", () => {
    const placed = placeBand({ left: 0.05, top: 0.25, width: 0.75, height: 0.1 }, 300);
    expect(placed).toEqual({ pageWidth: 400, left: -20, top: -100, width: 300, height: 40 });
  });
});

describe("the line height", () => {
  it("stays once the run fits", () => {
    expect(nextLineHeight(ORNATE_LINE.max, 500, 500)).toBeNull();
  });

  it("steps down for a run taller than its room", () => {
    const next = nextLineHeight(ORNATE_LINE.max, 1000, 700);
    expect(next).toBeLessThan(ORNATE_LINE.max);
    expect(next).toBeGreaterThanOrEqual(ORNATE_LINE.floor);
  });

  it("always moves, so a near miss cannot loop", () => {
    expect(nextLineHeight(120, 501, 500)).toBeLessThan(120);
  });

  it("never goes under the floor, and stays there", () => {
    expect(nextLineHeight(ORNATE_LINE.max, 9000, 500)).toBe(ORNATE_LINE.floor);
    expect(nextLineHeight(ORNATE_LINE.floor, 9000, 500)).toBeNull();
  });
});

describe("splitting a long run over cards", () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ y0: i * 80, y1: i * 80 + 80 }));

  it("keeps a run that fits on one card, with the air around its rows", () => {
    expect(splitRows(rows(4), 330, 400)).toEqual([{ top: 0, bottom: 330 }]);
  });

  it("evens the cards out and drops no row", () => {
    // Nine rows at five a card: five and four, never eight and one.
    expect(splitRows(rows(9), 720, 400)).toEqual([
      { top: 0, bottom: 400 },
      { top: 400, bottom: 720 },
    ]);
    const cards = splitRows(rows(11), 880, 400);
    expect(cards).toHaveLength(3);
    expect(cards[0].top).toBe(0);
    expect(cards[2].bottom).toBe(880);
    expect(cards[1].top).toBe(cards[0].bottom);
    expect(cards.every((c) => c.bottom - c.top <= 400)).toBe(true);
  });

  it("gives a row taller than its room a card of its own", () => {
    expect(splitRows(rows(2), 160, 50)).toHaveLength(2);
  });

  it("has no cards without rows", () => {
    expect(splitRows([], 0, 400)).toEqual([]);
  });
});

describe("grouping ayahs over cards", () => {
  it("takes the fewest cards that hold them, and evens them out", () => {
    expect(groupAyahs([3, 3, 3, 3], 8)).toEqual([2, 2]);
    expect(groupAyahs([1, 1, 1, 5, 2], 8)).toEqual([3, 2]);
  });

  it("counts a part row as a whole one", () => {
    expect(groupAyahs([4.2, 4.2], 8)).toEqual([1, 1]);
  });

  it("gives an ayah too long for a card its own", () => {
    expect(groupAyahs([2, 20, 2, 2], 8)).toEqual([1, 1, 2]);
  });
});

describe("laying a run out", () => {
  const ROOM = 640;
  // A passage of `ayahRows` rows an ayah at the smallest line; a larger line takes more.
  const layoutOf = (ayahRows: Record<number, number>, line: number, from: number, to: number) => {
    const grow = line / ORNATE_LINE.floor;
    const words = Object.entries(ayahRows)
      .map(([ayah, rows]) => ({ ayah: Number(ayah), x0: 0, x1: rows * 100 }))
      .filter(({ ayah }) => ayah >= from && ayah <= to);
    const count = Math.ceil(words.reduce((sum, w) => sum + w.x1 / 100, 0) * grow);
    return {
      line,
      height: count * line,
      rows: Array.from({ length: count }, (_, i) => ({ y0: i * line, y1: (i + 1) * line })),
      words,
    };
  };
  const settle = (ayahRows: Record<number, number>, from: number, to: number) => {
    let run = startRun(from, to);
    for (let guard = 0; guard < 100; guard++) {
      const part = run.parts.find((p) => !p.slices);
      if (!part) return run;
      const layout = layoutOf(ayahRows, run.line, part.from, part.to);
      run = advanceRun(run, part, layout, ROOM);
    }
    throw new Error("never settled");
  };
  const spans = (run: ReturnType<typeof startRun>) => run.parts.map(({ from, to }) => [from, to]);

  it("keeps a run that fits on one card at the largest line", () => {
    const run = settle({ 255: 1 }, 255, 255);
    expect(run.line).toBe(ORNATE_LINE.max);
    expect(runCards(run)).toHaveLength(1);
  });

  it("parts a long run between ayahs only", () => {
    const run = settle({ 255: 4, 256: 3, 257: 5, 258: 7 }, 255, 258);
    expect(spans(run)).toEqual([
      [255, 256],
      [257, 257],
      [258, 258],
    ]);
    expect(runCards(run)).toHaveLength(3);
  });

  it("draws the parts at the largest line all of them fit at", () => {
    const run = settle({ 1: 4, 2: 4 }, 1, 2);
    expect(spans(run)).toEqual([
      [1, 1],
      [2, 2],
    ]);
    expect(run.line).toBeGreaterThan(ORNATE_LINE.floor);
  });

  it("breaks inside an ayah only when no card holds it", () => {
    const run = settle({ 281: 2, 282: 12, 283: 3 }, 281, 283);
    expect(spans(run)).toEqual([
      [281, 281],
      [282, 282],
      [283, 283],
    ]);
    expect(run.parts.map((p) => p.slices?.length)).toEqual([1, 2, 1]);
    const cards = runCards(run);
    expect(cards.map((c) => c?.part.from)).toEqual([281, 282, 282, 283]);
  });

  it("parts again when a card came out taller than expected", () => {
    // Joined, these two take more rows than their words' widths say.
    const run = {
      line: ORNATE_LINE.floor,
      rows: { 1: 3, 2: 4, 3: 6 },
      parts: [
        { from: 1, to: 2, slices: null },
        { from: 3, to: 3, slices: null },
      ],
    };
    const next = advanceRun(run, run.parts[0], layoutOf({ 1: 4, 2: 5 }, run.line, 1, 2), ROOM);
    expect(spans(next)).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });

  it("ignores a layout of a part it no longer has", () => {
    const run = settle({ 1: 4, 2: 4 }, 1, 2);
    const whole = { from: 1, to: 2, slices: null };
    expect(advanceRun(run, whole, layoutOf({ 1: 4, 2: 4 }, run.line, 1, 2), ROOM)).toBe(run);
  });

  it("has no cards until every part is laid out", () => {
    expect(runCards(startRun(1, 2))).toEqual([]);
  });
});
