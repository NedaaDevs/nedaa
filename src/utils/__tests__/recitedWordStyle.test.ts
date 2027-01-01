import { LAYER } from "@quran.ws/qvp-react-native";

import { QURAN_THEME_COLORS } from "@/constants/Quran";
import {
  ENGINE_BAND,
  ENGINE_HIGHLIGHT_MODE,
  RECITATION_GLIDE_MS,
  RECITED_WORD_INK,
} from "@/constants/QuranEngine";
import { EnginePaper, EngineScheme, PageTone, RecitedWordLook } from "@/enums/quranReader";
import { contrast, over, TEXT_AA } from "@/test-helpers/contrast";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { keysOf } from "@/test-helpers/keysOf";
import { hexToOklab } from "@/test-helpers/oklch";
import { PAGE_456_ENTRIES } from "@/utils/__tests__/fixtures/tajweed/page456";
import { ayahKey } from "@/utils/quranVerse";
import { pageLastWords, recitationBand, type RecitedWord } from "@/utils/recitationFollow";
import { engineThemeFor, legacyThemeFor } from "@/utils/engineTheme";
import { recitationStyle, recitedInkFor } from "@/utils/recitedWordStyle";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

const engine = getEnginePageIndex();
const page = 456;
const lastWords = pageLastWords(
  PAGE_456_ENTRIES.map(([wordKey]) => {
    const [surah, ayah, word] = wordKey.split(":").map(Number);
    return { ayahKey: ayahKey({ surah, ayah }), word };
  })
);
const ayah = { surah: 38, ayah: 43 };
const WASH = "rgba(28, 93, 125, 0.15)";
const WASH_HEX = "#1c5d7d26";
const INK = "#1F6F96";
const INK_HEX = "#1f6f96ff";

const mark = (
  look: RecitedWordLook,
  tajweed = false,
  extra: { word?: RecitedWord | null; isWordHidden?: (w: RecitedWord) => boolean } = {}
) =>
  recitationBand({
    playing: ayah,
    page,
    index: engine,
    colour: WASH,
    still: false,
    word: { ayah, index: 2 },
    lastWords,
    wordMark: { look, ink: INK, tajweed },
    ...extra,
  });

describe("the recited word's look", () => {
  it("draws today's band for Band", () => {
    expect(mark(RecitedWordLook.BAND)).toEqual({
      id: `${ENGINE_BAND.RECITATION}:38:43:2`,
      target: "38:43:2",
      style: {
        mode: ENGINE_HIGHLIGHT_MODE.BAND,
        band: WASH_HEX,
        layer: LAYER.HIGHLIGHT,
        transitionMs: 0,
      },
    });
    expect(mark(RecitedWordLook.BAND, true)).toEqual(mark(RecitedWordLook.BAND));
  });

  it("colours the word's letters for Coloured word, with no band", () => {
    expect(mark(RecitedWordLook.COLOURED)?.style).toEqual({
      mode: ENGINE_HIGHLIGHT_MODE.INK,
      ink: INK_HEX,
      layer: LAYER.HIGHLIGHT,
      transitionMs: 0,
    });
  });

  it("keeps the band under a coloured word while tajweed colours are drawn", () => {
    expect(mark(RecitedWordLook.COLOURED, true)?.style).toEqual({
      mode: ENGINE_HIGHLIGHT_MODE.BOTH,
      ink: INK_HEX,
      band: WASH_HEX,
      layer: LAYER.HIGHLIGHT,
      transitionMs: 0,
    });
  });

  it.each(Object.values(RecitedWordLook))("gives a hidden word nothing for %s", (look) => {
    expect(mark(look, true, { isWordHidden: () => true })).toBeNull();
    expect(mark(look, false, { isWordHidden: () => true })).toBeNull();
  });

  it.each(Object.values(RecitedWordLook))("marks the whole ayah as a band for %s", (look) => {
    expect(mark(look, true, { word: null })?.style).toEqual({
      mode: ENGINE_HIGHLIGHT_MODE.BAND,
      band: WASH_HEX,
      layer: LAYER.HIGHLIGHT,
      transitionMs: RECITATION_GLIDE_MS,
    });
  });
});

describe("recitedInkFor", () => {
  it("takes the Night ink in dark mode for every page colour, and each tone's own by day", () => {
    for (const tone of Object.values(PageTone)) {
      expect(recitedInkFor({ tone, scheme: EngineScheme.DARK })).toBe(
        RECITED_WORD_INK[EnginePaper.NIGHT]
      );
      expect(recitedInkFor({ tone, scheme: EngineScheme.LIGHT })).toBe(RECITED_WORD_INK[tone]);
    }
  });
});

// A coloured word closer than this to the body ink in OKLab reads as plain ink.
const MIN_INK_DISTANCE = 0.065;

describe("the coloured word's ink", () => {
  const looks = keysOf(PageTone).flatMap((tone) =>
    keysOf(EngineScheme).map((scheme) => ({ tone: PageTone[tone], scheme: EngineScheme[scheme] }))
  );
  const drawn = looks.flatMap((look) => [true, false].map((tajweed) => ({ ...look, tajweed })));

  // Measured on what the page draws under the ink: its paper, with the wash
  // laid over it when the band is drawn too.
  it.each(drawn)(
    "reads as text on its ground and stands apart from the body ink on $tone $scheme, tajweed $tajweed",
    ({ tajweed, ...look }) => {
      const { paperColor, defaultInk } = engineThemeFor(look);
      const style = recitationStyle({
        wash: QURAN_THEME_COLORS[legacyThemeFor(look)].highlightColor,
        ms: 0,
        mark: { look: RecitedWordLook.COLOURED, ink: recitedInkFor(look), tajweed },
      });
      const ink = String(style.ink ?? "").slice(0, 7);
      const ground = style.band ? over(String(style.band), paperColor) : paperColor;
      const a = hexToOklab(ink);
      const b = hexToOklab(defaultInk);
      expect(contrast(ink, ground)).toBeGreaterThanOrEqual(TEXT_AA);
      expect(Math.hypot(a.L - b.L, a.a - b.a, a.b - b.b)).toBeGreaterThanOrEqual(MIN_INK_DISTANCE);
    }
  );
});
