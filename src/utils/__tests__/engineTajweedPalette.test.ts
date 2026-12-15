import { TAJWEED_FAMILY, type TajweedFamily } from "@/constants/tajweedFamilies";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import { contrast, TEXT_AA } from "@/test-helpers/contrast";
import { keysOf } from "@/test-helpers/keysOf";
import { hexToOklab } from "@/test-helpers/oklch";
import { engineThemeFor } from "@/utils/engineTheme";
import { tajweedPaletteFor } from "@/utils/engineTajweed";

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
