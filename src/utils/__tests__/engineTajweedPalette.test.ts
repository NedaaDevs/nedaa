import {
  BOOKMARK_COLOR_ORDER,
  HIGHLIGHT_COLOR_ORDER,
  HIGHLIGHT_COLORS,
  highlightTint,
} from "@/constants/Quran";
import { TAJWEED_FAMILY, type TajweedFamily } from "@/constants/tajweedFamilies";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import { contrast, over, TEXT_AA } from "@/test-helpers/contrast";
import { keysOf } from "@/test-helpers/keysOf";
import { hexToOklab } from "@/test-helpers/oklch";
import { bookmarkInk } from "@/utils/bookmarkMarker";
import { engineThemeFor, legacyThemeFor, type EngineLook } from "@/utils/engineTheme";
import { similarMarkInkFor, tajweedPaletteFor } from "@/utils/engineTajweed";

jest.mock("@quran.ws/qvp-react-native", () => ({
  LAYER: { THEME: 10 },
  LETTER_PART: { BODY_AND_DOTS: 1 },
  Sel: {},
}));

// Two rule colours closer than this in OKLab read as one rule on a page.
const MIN_FAMILY_DISTANCE = 0.065;

// Every page colour in light and dark mode, each on the paper it draws on.
const LOOKS = keysOf(PageTone).flatMap((tone) =>
  keysOf(EngineScheme).map((scheme) => ({
    tone: PageTone[tone],
    scheme: EngineScheme[scheme],
  }))
);

const distance = (a: string, b: string) => {
  const x = hexToOklab(a);
  const y = hexToOklab(b);
  return Math.hypot(x.L - y.L, x.a - y.a, x.b - y.b);
};

describe("tajweedPaletteFor", () => {
  it.each(LOOKS)("keeps every rule at text contrast on $tone $scheme", (look) => {
    const { paperColor } = engineThemeFor(look);
    const palette = tajweedPaletteFor(look);

    for (const family of Object.values(TAJWEED_FAMILY)) {
      expect({ family, ratio: contrast(palette[family], paperColor) >= TEXT_AA }).toEqual({
        family,
        ratio: true,
      });
    }
  });

  it.each(LOOKS)("keeps every rule apart from the others on $tone $scheme", (look) => {
    const palette = tajweedPaletteFor(look);
    const families: TajweedFamily[] = Object.values(TAJWEED_FAMILY);

    for (const [i, a] of families.entries()) {
      for (const b of families.slice(i + 1)) {
        // Both natural-madd slots name one rule, so they may sit close.
        if ([a, b].includes(TAJWEED_FAMILY.ORANGE) && [a, b].includes(TAJWEED_FAMILY.GOLD)) {
          continue;
        }
        expect({ a, b, apart: distance(palette[a], palette[b]) >= MIN_FAMILY_DISTANCE }).toEqual({
          a,
          b,
          apart: true,
        });
      }
    }
  });

  it("draws Night with one palette whatever the light tone", () => {
    expect(tajweedPaletteFor({ tone: PageTone.SEPIA, scheme: EngineScheme.DARK })).toEqual(
      tajweedPaletteFor({ tone: PageTone.WHITE, scheme: EngineScheme.DARK })
    );
  });
});

// A mark, not text: WCAG's floor for a graphic against its paper.
const MARK_CONTRAST = 3;
// Twice the gap two rule colours need, so the dot never reads as a rule.
const MIN_MARK_DISTANCE = 2 * MIN_FAMILY_DISTANCE;

const SIMILAR_INKS = [
  { tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT, off: "#1C5D7D", on: "#1C1C1C" },
  { tone: PageTone.WHITE, scheme: EngineScheme.LIGHT, off: "#7A5C12", on: "#1A1A1A" },
  { tone: PageTone.SEPIA, scheme: EngineScheme.LIGHT, off: "#7A5C12", on: "#2C1810" },
  ...keysOf(PageTone).map((tone) => ({
    tone: PageTone[tone],
    scheme: EngineScheme.DARK,
    off: "#9CCBE6",
    on: "#E8E0D4",
  })),
];

// The ribbon and highlight colours a page can carry, washes laid on its paper.
const otherMarks = (look: EngineLook): string[] => {
  const quranTheme = legacyThemeFor(look);
  const { paperColor } = engineThemeFor(look);
  return [
    ...BOOKMARK_COLOR_ORDER.map((c) => bookmarkInk(c, quranTheme)),
    ...HIGHLIGHT_COLOR_ORDER.map((c) => HIGHLIGHT_COLORS[c].solid),
    ...HIGHLIGHT_COLOR_ORDER.map((c) => over(rgbaHex(highlightTint(c, quranTheme)), paperColor)),
  ];
};

const rgbaHex = (rgba: string): string => {
  const [r, g, b, a] = (rgba.match(/[\d.]+/g) ?? []).map(Number);
  const byte = (v: number) => Math.round(v).toString(16).padStart(2, "0");
  return `#${byte(r)}${byte(g)}${byte(b)}${byte(a * 255)}`;
};

describe("similarMarkInkFor", () => {
  it.each(SIMILAR_INKS)("keeps the marker ink on $tone $scheme with tajweed off", (row) => {
    expect(similarMarkInkFor(row, engineThemeFor(row).defaultInk, false)).toBe(row.off);
  });

  it.each(SIMILAR_INKS)("takes the body ink on $tone $scheme with tajweed on", (row) => {
    expect(similarMarkInkFor(row, engineThemeFor(row).defaultInk, true)).toBe(row.on);
  });

  it.each(LOOKS)("stands at mark contrast on $tone $scheme with tajweed on", (look) => {
    const ratio = contrast(
      similarMarkInkFor(look, engineThemeFor(look).defaultInk, true),
      engineThemeFor(look).paperColor
    );
    expect(ratio).toBeGreaterThanOrEqual(MARK_CONTRAST);
  });

  it.each(LOOKS)("stays apart from every rule ink on $tone $scheme", (look) => {
    const ink = similarMarkInkFor(look, engineThemeFor(look).defaultInk, true);
    const palette = tajweedPaletteFor(look);
    for (const family of Object.values(TAJWEED_FAMILY)) {
      expect({ family, apart: distance(ink, palette[family]) >= MIN_MARK_DISTANCE }).toEqual({
        family,
        apart: true,
      });
    }
  });

  it.each(LOOKS)("stays apart from the ribbons and highlights on $tone $scheme", (look) => {
    const ink = similarMarkInkFor(look, engineThemeFor(look).defaultInk, true);
    for (const other of otherMarks(look)) {
      expect({ other, apart: distance(ink, other) >= MIN_MARK_DISTANCE }).toEqual({
        other,
        apart: true,
      });
    }
  });
});
