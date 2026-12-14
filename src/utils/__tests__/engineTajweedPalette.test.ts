import {
  TAJWEED_BODY_PART,
  TAJWEED_FAMILY,
  type TajweedEntry,
  type TajweedFamily,
} from "@/constants/tajweedFamilies";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import { contrast, TEXT_AA } from "@/test-helpers/contrast";
import { keysOf } from "@/test-helpers/keysOf";
import { hexToOklab } from "@/test-helpers/oklch";
import { engineThemeFor } from "@/utils/engineTheme";
import { ayahTajweedSwatches, tajweedPaletteFor } from "@/utils/engineTajweed";

jest.mock("@quran.ws/qvp-react-native", () => ({
  LAYER: { THEME: 10 },
  LETTER_PART: { BODY_AND_DOTS: 1 },
  Sel: {},
}));

// Two rule colours closer than this in OKLab read as one rule on a page.
const MIN_FAMILY_DISTANCE = 0.065;

const LOOKS = [
  ...keysOf(PageTone).map((key) => ({ tone: PageTone[key], scheme: EngineScheme.LIGHT })),
  { tone: PageTone.NEDAA, scheme: EngineScheme.DARK },
];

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

describe("ayahTajweedSwatches", () => {
  const look = { tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT };
  const palette = tajweedPaletteFor(look);
  const entries: readonly TajweedEntry[] = [
    ["2:3:1", 0, TAJWEED_BODY_PART, TAJWEED_FAMILY.GREEN],
    ["2:3:2", 1, 0, TAJWEED_FAMILY.SILENT],
    ["2:3:4", 0, TAJWEED_BODY_PART, TAJWEED_FAMILY.GREEN],
    ["2:30:1", 0, TAJWEED_BODY_PART, TAJWEED_FAMILY.RED],
  ];

  it("gives the ayah's rules in reading order, each once, in the page's colours", () => {
    const swatches = ayahTajweedSwatches(entries, "2:3", palette);

    expect(swatches.map(({ hex }) => hex)).toEqual([
      palette[TAJWEED_FAMILY.GREEN],
      palette[TAJWEED_FAMILY.SILENT],
    ]);
  });

  it("names each family by the slot the rule list reads", () => {
    const [ghunnah, silent] = ayahTajweedSwatches(entries, "2:3", palette);

    expect(ghunnah?.index).toBe(6);
    expect(silent?.index).toBe(1);
  });
});
