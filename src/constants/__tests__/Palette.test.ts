import config from "../../../tamagui.config";
import {
  BRIGHTNESS,
  COLOR_TOKENS,
  NEDAA_DARK,
  NEDAA_LIGHT,
  PHASE_GRADIENTS,
  PLACE_HERO_PAINT,
  RINGING_GROUND,
} from "@/constants/Palette";
import { PLACE_HERO_TONE } from "@/constants/PlaceHero";
import { mixOklch, oklchToHex } from "@/test-helpers/oklch";

/** Each palette carries the least forgiving surface its tokens sit on. */
const PALETTES = [
  { name: "light", tokens: NEDAA_LIGHT, worstSurface: NEDAA_LIGHT.bg.hex },
  { name: "dark", tokens: NEDAA_DARK, worstSurface: NEDAA_DARK.surface2.hex },
] as const;

/** Relative luminance, then the WCAG ratio. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("palette", () => {
  describe.each(PALETTES)("$name", ({ tokens }) => {
    it.each(Object.entries(tokens))("%s converts from its oklch source", (_token, entry) => {
      expect(oklchToHex(entry.oklch)).toBe(entry.hex);
    });

    it("declares every token, so neither palette silently inherits", () => {
      expect(Object.keys(tokens).sort()).toEqual([...COLOR_TOKENS].sort());
    });
  });

  // 4.5:1 for text, 3:1 for a graphical object. `warn` is icon-only in the design.
  const MINIMUM: Record<string, number> = {
    fg: 4.5,
    muted: 4.5,
    accent: 4.5,
    danger: 4.5,
    success: 4.5,
    warn: 3,
  };

  describe.each(PALETTES)("$name contrast", ({ tokens, worstSurface }) => {
    it.each(Object.keys(MINIMUM))("%s clears its bar", (token) => {
      const hex = tokens[token as keyof typeof tokens].hex;

      expect(contrast(hex, worstSurface)).toBeGreaterThanOrEqual(MINIMUM[token]);
    });
  });

  // A row tile carries an accent glyph; an icon, so the graphical bar.
  it.each(PALETTES)("$name accent glyph clears 3:1 on the row tile", ({ tokens }) => {
    expect(contrast(tokens.accent.hex, tokens.tile.hex)).toBeGreaterThanOrEqual(3);
  });

  // A filled number badge writes bg ink on an accent fill; text, so 4.5:1.
  it.each(PALETTES)("$name bg ink clears 4.5:1 on an accent fill", ({ tokens }) => {
    expect(contrast(tokens.bg.hex, tokens.accent.hex)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps alpha tokens at 8 digits and the rest at 6", () => {
    for (const { tokens } of PALETTES) {
      for (const [token, entry] of Object.entries(tokens)) {
        const digits = entry.oklch.includes("/") ? 9 : 7;
        expect(`${token}:${entry.hex.length}`).toBe(`${token}:${digits}`);
      }
    }
  });
});

describe("material and tint tokens", () => {
  const SURFACE_TOKENS = {
    light: {
      hairline: "#081D3614",
      surfaceGlass: "#E7F9FFA8",
      surfaceFloat: "#E7F9FFD6",
      highlight: "#FFFFFF8C",
      accentGlow: "#0053722E",
    },
    dark: {
      hairline: "#DCEAF21A",
      surfaceGlass: "#0D23469E",
      surfaceFloat: "#071C3BD6",
      highlight: "#FFFFFF14",
      accentGlow: "#DBBB5629",
    },
  } as const;

  it.each(Object.entries(SURFACE_TOKENS.light))("light %s is %s", (token, hex) => {
    expect(NEDAA_LIGHT[token as keyof typeof NEDAA_LIGHT].hex).toBe(hex);
  });

  it.each(Object.entries(SURFACE_TOKENS.dark))("dark %s is %s", (token, hex) => {
    expect(NEDAA_DARK[token as keyof typeof NEDAA_DARK].hex).toBe(hex);
  });

  it.each(PALETTES)("$name bar is the surfaceFloat value", ({ tokens }) => {
    expect(tokens.bar).toEqual(tokens.surfaceFloat);
  });

  // Sheets, dialogs and the mini bar sit over text; any alpha shows it through.
  it.each([
    ["light", NEDAA_LIGHT, "#E7F9FF"],
    ["dark", NEDAA_DARK, "#071C3B"],
  ] as const)("%s raised is opaque, %s", (_name, tokens, hex) => {
    expect(tokens.raised.hex).toBe(hex);
    expect(tokens.raised.oklch).not.toContain("/");
  });

  it("light surface2Soft is the surface2 value", () => {
    expect(NEDAA_LIGHT.surface2Soft).toEqual(NEDAA_LIGHT.surface2);
  });

  it("light surface2 runs at .60 alpha", () => {
    expect(NEDAA_LIGHT.surface2.oklch).toBe("oklch(95% 0.032 225 / .6)");
  });

  it.each([
    ["light", NEDAA_LIGHT, "#081D3612"],
    ["dark", NEDAA_DARK, "#DCEAF214"],
  ] as const)("%s pressed wash is %s", (_name, tokens, hex) => {
    expect(tokens.pressed.hex).toBe(hex);
  });
});

// A borderless pill and the segmented track are tints, not drawn lines.
describe("tint tokens", () => {
  it.each([
    ["light", NEDAA_LIGHT, "#0053721F", "#081D3612", "#9F6B1E24"],
    ["dark", NEDAA_DARK, "#DBBB561F", "#DCEAF212", "#D9AC5E24"],
  ] as const)(
    "%s tints the accent, the ink and the warn colour",
    (_n, tokens, accent, quiet, warn) => {
      expect(tokens.accentTint.hex).toBe(accent);
      expect(tokens.quietTint.hex).toBe(quiet);
      expect(tokens.warnTint.hex).toBe(warn);
    }
  );

  // A tile's fill is its glyph's theme colour at low alpha, so both share a hue.
  it.each([
    ["light", config.themes.light],
    ["dark", config.themes.dark],
  ] as const)("%s tints the success and danger glyph colours", (_n, theme) => {
    expect(theme.successTint.val).toBe(`${theme.success.val}24`);
    expect(theme.dangerTint.val).toBe(`${theme.danger.val}1F`);
  });

  // A danger note's outline is its ink at half strength, so both share a hue.
  it.each([
    ["light", config.themes.light],
    ["dark", config.themes.dark],
  ] as const)("%s edges a danger note in the danger colour at half alpha", (_n, theme) => {
    expect(theme.dangerEdge.val).toBe(`${theme.danger.val}80`);
  });
});

describe("phase gradients", () => {
  const entries = Object.entries(PHASE_GRADIENTS).flatMap(([phase, byBrightness]) =>
    Object.entries(byBrightness)
      .filter(([, gradient]) => gradient !== null)
      .map(([brightness, gradient]) => [`${phase}/${brightness}`, brightness, gradient!] as const)
  );

  it.each(entries)("%s mixes to its stated hex", (_name, _brightness, gradient) => {
    expect(mixOklch(gradient.base.hex, gradient.tint, gradient.percent)).toBe(gradient.to);
  });

  it.each(entries)("%s starts from colours true to their oklch", (_name, _b, gradient) => {
    expect(oklchToHex(gradient.from.oklch)).toBe(gradient.from.hex);
    expect(oklchToHex(gradient.base.oklch)).toBe(gradient.base.hex);
  });

  it("declares both brightnesses for every phase", () => {
    for (const byBrightness of Object.values(PHASE_GRADIENTS)) {
      expect(Object.keys(byBrightness).sort()).toEqual(Object.values(BRIGHTNESS).sort());
    }
  });
});

describe("place hero paints", () => {
  const paints = Object.entries(PLACE_HERO_PAINT).flatMap(([tone, byBrightness]) =>
    Object.entries(byBrightness).map(
      ([brightness, paint]) => [`${tone}/${brightness}`, paint] as const
    )
  );

  it.each(paints)("%s draws colours true to their oklch", (_name, paint) => {
    for (const { color } of paint.stops) expect(oklchToHex(color.oklch)).toBe(color.hex);
    expect(oklchToHex(paint.skyline.oklch)).toBe(paint.skyline.hex);
  });

  it.each(paints)("%s runs its stops from 0 to 100 in order", (_name, paint) => {
    const at = paint.stops.map((stop) => stop.at);
    expect(at[0]).toBe(0);
    expect(at[at.length - 1]).toBe(100);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("paints every tone in both brightnesses", () => {
    expect(Object.keys(PLACE_HERO_PAINT).sort()).toEqual(Object.values(PLACE_HERO_TONE).sort());
    for (const byBrightness of Object.values(PLACE_HERO_PAINT)) {
      expect(Object.keys(byBrightness).sort()).toEqual(Object.values(BRIGHTNESS).sort());
    }
  });
});

describe("ringing ground", () => {
  const grounds = Object.entries(RINGING_GROUND);

  it.each(grounds)("%s draws colours true to their oklch", (_brightness, ground) => {
    for (const entry of [ground.base, ground.glow, ground.clear]) {
      expect(oklchToHex(entry.oklch)).toBe(entry.hex);
    }
  });

  it.each(grounds)("%s fades its glow to nothing", (_brightness, ground) => {
    expect(ground.clear.hex.slice(-2)).toBe("00");
  });

  it("declares both brightnesses", () => {
    expect(Object.keys(RINGING_GROUND).sort()).toEqual(Object.values(BRIGHTNESS).sort());
  });
});
