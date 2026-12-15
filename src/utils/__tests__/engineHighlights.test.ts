import { LAYER } from "@quran.ws/qvp-react-native";

import {
  HIGHLIGHT_COLOR_ORDER,
  QURAN_THEME_COLORS,
  TOTAL_PAGES,
  highlightTint,
} from "@/constants/Quran";
import { ENGINE_HIGHLIGHT_MODE, HIGHLIGHT_FIRST_COLOURS } from "@/constants/QuranEngine";
import { HighlightColor, QuranTheme } from "@/enums/quran";
import type { Highlight } from "@/stores/quranHighlights";
import {
  pageHighlights,
  usedHighlightColours,
  visibleHighlightColours,
} from "@/utils/engineHighlights";
import { fixtureAtlas } from "@/test-helpers/engineAtlasMock";
import { toEngineColour } from "@/utils/engineColour";
import { pageIndexFromAtlas, parseKey } from "@/utils/mushafAddress";

import quranDbFixture from "@/utils/__tests__/fixtures/engine/quran-db-pages.json";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

const atlas = fixtureAtlas;
const index = pageIndexFromAtlas(atlas);

const allAyahKeys = atlas.surahs.flatMap((s) =>
  Array.from({ length: s.ayahs }, (_, i) => `${s.n}:${i + 1}`)
);
const split = (key: string): [number, number] => {
  const { surah, ayah } = parseKey(key);
  return [surah, ayah];
};

// quran.db's ayahs.page: the page a 2.x highlight carries, the V1 print's.
const quranDbOverrides: Record<string, number> = quranDbFixture.pages;
const storedPage = (key: string): number => quranDbOverrides[key] ?? index.pageOf(...split(key))!;

// A 2.x install's "quran-highlights" entry with every ayah highlighted, read
// back as the persist envelope master writes.
const ENVELOPE_2X = JSON.stringify({
  state: {
    highlights: allAyahKeys.map((key, i) => {
      const [surah, ayah] = split(key);
      return {
        surah,
        ayah,
        page: storedPage(key),
        color: HIGHLIGHT_COLOR_ORDER[i % HIGHLIGHT_COLOR_ORDER.length],
        createdAt: i,
      };
    }),
    labels: {},
  },
  version: 0,
});
const highlights2x: Highlight[] = JSON.parse(ENVELOPE_2X).state.highlights;

const THEME = QuranTheme.NEDAA_LIGHT;
const bandsOn = (page: number, highlights: Highlight[] = highlights2x) =>
  pageHighlights({ page, highlights, selected: null, index, quranTheme: THEME });

// The ayahs the engine prints on a page, from the atlas.
const ayahsOn = (page: number) => allAyahKeys.filter((key) => index.pageOf(...split(key)) === page);

describe("pageHighlights", () => {
  it("bands every stored highlight on the engine page that prints its ayah", () => {
    const seen = new Map<string, number>();
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const bands = bandsOn(page);
      expect(bands.map((b) => b.target)).toEqual(ayahsOn(page));
      for (const band of bands) seen.set(String(band.target), page);
    }
    expect(seen.size).toBe(allAyahKeys.length);
  });

  it("places the 56 ayahs whose stored page is the older print by their ayah", () => {
    const moved = Object.keys(quranDbOverrides);
    expect(moved).toHaveLength(56);
    for (const key of moved) {
      const enginePage = index.pageOf(...split(key))!;
      expect(enginePage).not.toBe(storedPage(key));
      expect(bandsOn(enginePage).map((b) => b.target)).toContain(key);
      expect(bandsOn(storedPage(key)).map((b) => b.target)).not.toContain(key);
    }
  });

  it("paints a highlight as a band of its colour's wash on the highlight layer", () => {
    const [band] = bandsOn(50, [
      { surah: 3, ayah: 1, page: 50, color: HighlightColor.TEAL, createdAt: 0 },
    ]);
    expect(band.style).toEqual({
      mode: ENGINE_HIGHLIGHT_MODE.BAND,
      band: "#2e9aa033",
      layer: LAYER.HIGHLIGHT,
    });
  });

  it("keeps a highlight's id when its colour changes, so the band restyles in place", () => {
    const one = bandsOn(50, [
      { surah: 3, ayah: 1, page: 50, color: HighlightColor.RED, createdAt: 0 },
    ]);
    const two = bandsOn(50, [
      { surah: 3, ayah: 1, page: 50, color: HighlightColor.BLUE, createdAt: 1 },
    ]);
    expect(one[0].id).toBe(two[0].id);
  });

  it("bands the chosen ayah above the highlights, only on its own page", () => {
    const selected = { surah: 2, ayah: 255 };
    const on = pageHighlights({
      page: 42,
      highlights: [{ surah: 2, ayah: 255, page: 42, color: HighlightColor.TEAL, createdAt: 0 }],
      selected,
      index,
      quranTheme: THEME,
    });
    expect(on).toEqual([
      expect.objectContaining({
        target: "2:255",
        style: expect.objectContaining({ layer: LAYER.HIGHLIGHT }),
      }),
      {
        id: expect.any(String),
        target: "2:255",
        style: {
          mode: ENGINE_HIGHLIGHT_MODE.BAND,
          band: toEngineColour(QURAN_THEME_COLORS[THEME].highlightColor),
          layer: LAYER.SELECTION,
        },
      },
    ]);
    expect(on[1].style!.layer!).toBeGreaterThan(LAYER.HIGHLIGHT);
    const off = pageHighlights({
      page: 43,
      highlights: [],
      selected,
      index,
      quranTheme: THEME,
    });
    expect(off).toEqual([]);
  });

  it("gives every band on a page its own id", () => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const first = ayahsOn(page)[0];
      const [surah, ayah] = split(first);
      const ids = pageHighlights({
        page,
        highlights: highlights2x,
        selected: { surah, ayah },
        index,
        quranTheme: THEME,
      }).map((b) => b.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("uses the dark wash on Night paper", () => {
    const [band] = pageHighlights({
      page: 50,
      highlights: [{ surah: 3, ayah: 1, page: 50, color: HighlightColor.TEAL, createdAt: 0 }],
      selected: null,
      index,
      quranTheme: QuranTheme.DARK,
    });
    expect(band.style!.band).toBe(
      toEngineColour(highlightTint(HighlightColor.TEAL, QuranTheme.DARK))
    );
  });

  it("skips an ayah the page index does not know", () => {
    expect(
      bandsOn(1, [{ surah: 1, ayah: 99, page: 1, color: HighlightColor.RED, createdAt: 0 }])
    ).toEqual([]);
  });
});

describe("visibleHighlightColours", () => {
  const rest = HIGHLIGHT_COLOR_ORDER.filter((c) => !HIGHLIGHT_FIRST_COLOURS.includes(c));

  it("takes the store's colours through the same pair the picker runs", () => {
    const h = (color: HighlightColor): Highlight => ({
      surah: 1,
      ayah: 1,
      page: 1,
      color,
      createdAt: 0,
    });
    const used = usedHighlightColours([h(rest[0]), h(rest[0]), h(HIGHLIGHT_FIRST_COLOURS[1])]);
    expect(visibleHighlightColours(used)).toEqual({
      shown: [...HIGHLIGHT_FIRST_COLOURS, rest[0]],
      more: 2,
    });
  });

  it("shows the first four and counts the other three when none is used", () => {
    expect(visibleHighlightColours([])).toEqual({ shown: HIGHLIGHT_FIRST_COLOURS, more: 3 });
  });

  it("adds nothing for a used colour already among the first four", () => {
    expect(visibleHighlightColours([HIGHLIGHT_FIRST_COLOURS[0]])).toEqual({
      shown: HIGHLIGHT_FIRST_COLOURS,
      more: 3,
    });
  });

  it("adds one used colour from the rest after the four", () => {
    expect(visibleHighlightColours([rest[0]])).toEqual({
      shown: [...HIGHLIGHT_FIRST_COLOURS, rest[0]],
      more: 2,
    });
  });

  it("keeps the four in place when all four are used", () => {
    expect(visibleHighlightColours([...HIGHLIGHT_FIRST_COLOURS].reverse())).toEqual({
      shown: HIGHLIGHT_FIRST_COLOURS,
      more: 3,
    });
  });

  it("adds the used ones of the rest in the shipped order, with five used", () => {
    const used = [
      rest[2],
      ...HIGHLIGHT_FIRST_COLOURS.slice(0, 2),
      rest[0],
      HIGHLIGHT_FIRST_COLOURS[3],
    ];
    expect(visibleHighlightColours(used)).toEqual({
      shown: [...HIGHLIGHT_FIRST_COLOURS, rest[0], rest[2]],
      more: 1,
    });
  });

  it("shows all seven with nothing more when all seven are used", () => {
    const { shown, more } = visibleHighlightColours([...HIGHLIGHT_COLOR_ORDER]);
    expect(new Set(shown)).toEqual(new Set(HIGHLIGHT_COLOR_ORDER));
    expect(shown.slice(0, 4)).toEqual(HIGHLIGHT_FIRST_COLOURS);
    expect(more).toBe(0);
  });
});

describe("usedHighlightColours", () => {
  it("lists each colour in use once", () => {
    expect(new Set(usedHighlightColours(highlights2x))).toEqual(new Set(HIGHLIGHT_COLOR_ORDER));
    expect(usedHighlightColours(highlights2x)).toHaveLength(HIGHLIGHT_COLOR_ORDER.length);
    expect(usedHighlightColours([])).toEqual([]);
  });
});
