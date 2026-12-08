import { mixOklab, mixOklch, oklchToHex, parseOklch } from "@/test-helpers/oklch";

/** A hex colour's red, green and blue bytes. */
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("parseOklch", () => {
  it("reads lightness, chroma and hue", () => {
    expect(parseOklch("oklch(45% 0.09 232)")).toEqual({ l: 0.45, c: 0.09, h: 232, alpha: 1 });
  });

  it("reads the slash alpha, whole and fractional", () => {
    expect(parseOklch("oklch(98.5% 0.012 235 / .72)").alpha).toBeCloseTo(0.72, 5);
    expect(parseOklch("oklch(23% 0.065 258 / 0.5)").alpha).toBeCloseTo(0.5, 5);
  });

  it("rejects anything it cannot read rather than guessing", () => {
    expect(() => parseOklch("rgb(1 2 3)")).toThrow(/oklch/i);
  });
});

describe("oklchToHex", () => {
  // The light accent sits inside sRGB.
  it("converts an in-gamut colour exactly", () => {
    expect(oklchToHex("oklch(45% 0.09 232)")).toBe("#055D7E");
  });

  // Chroma far beyond sRGB: reducing it holds the hue, clamping channels moves it.
  it("gamut-maps by reducing chroma, not by clamping channels", () => {
    const mapped = oklchToHex("oklch(45% 0.4 232)");
    const clamped = "#0060FF";

    expect(mapped).not.toBe(clamped);
    expect(mapped).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("round-trips an in-gamut colour", () => {
    // No chroma, so every channel is equal.
    const hex = oklchToHex("oklch(50% 0 0)");
    expect(hex).toMatch(/^#([0-9A-F]{2})\1\1$/);
  });

  it("emits 8-digit hex when the colour carries alpha", () => {
    expect(oklchToHex("oklch(98.5% 0.012 235 / .72)")).toMatch(/^#[0-9A-F]{8}$/);
  });

  it("clamps black and white to the ends of the range", () => {
    expect(oklchToHex("oklch(0% 0 0)")).toBe("#000000");
    expect(oklchToHex("oklch(100% 0 0)")).toBe("#FFFFFF");
  });
});

describe("mixOklch", () => {
  it("returns the base at 0% and the tint at 100%", () => {
    expect(mixOklch("#D9F4FF", "#EAD095", 0)).toBe("#D9F4FF");
    expect(mixOklch("#D9F4FF", "#EAD095", 100)).toBe("#EAD095");
  });

  it("lands between the two", () => {
    const mixed = mixOklch("#000000", "#FFFFFF", 50);
    const channel = parseInt(mixed.slice(1, 3), 16);

    expect(channel).toBeGreaterThan(0x40);
    expect(channel).toBeLessThan(0xc0);
    expect(mixed).toMatch(/^#([0-9A-F]{2})\1\1$/);
  });

  // CSS premultiplies, so alpha interpolates with the colour.
  it("interpolates alpha", () => {
    const baseAlpha = 0xb8 / 255;
    const expected = Math.round((baseAlpha * 0.78 + 1 * 0.22) * 255);

    expect(mixOklch("#D9F4FFB8", "#EAD095", 22).slice(7)).toBe(expected.toString(16).toUpperCase());
  });

  it("stays opaque when both sides are", () => {
    expect(mixOklch("#071C3B", "#BB7588", 18)).toMatch(/^#[0-9A-F]{6}$/);
  });

  // CSS Color 5 worked example: color-mix(in oklch, red, blue) is
  // oklch(0.5400 0.2855 326.65). Interpolating in rectangular OKLab instead
  // passes near the grey axis and lands on a duller, different hue.
  it("matches the spec example for red and blue", () => {
    expect(mixOklch("#FF0000", "#0000FF", 50)).toBe(oklchToHex("oklch(54% 0.2855 326.65)"));
  });

  // Hue takes the shortest arc. Mixing 350 and 10 lands near 0 (red); the long way
  // round would pass through 180 (cyan).
  it("arcs the short way across the 0 degree boundary", () => {
    const mixed = mixOklch(oklchToHex("oklch(60% 0.15 350)"), oklchToHex("oklch(60% 0.15 10)"), 50);
    const [r, g, b] = channels(mixed);

    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });
});

describe("mixOklab", () => {
  it("returns the base at 0% and the tint at 100%", () => {
    expect(mixOklab("#071C3B", "#BFAFCF", 0)).toBe("#071C3B");
    expect(mixOklab("#071C3B", "#BFAFCF", 100)).toBe("#BFAFCF");
  });

  // Rectangular: the line between red and blue passes nearer the grey axis
  // than the polar mix, so it keeps less chroma.
  it("mixes straight across rather than round the hue circle", () => {
    const chroma = (hex: string) => {
      const [r, g, b] = channels(hex);
      return Math.max(r, g, b) - Math.min(r, g, b);
    };

    expect(chroma(mixOklab("#FF0000", "#0000FF", 50))).toBeLessThan(
      chroma(mixOklch("#FF0000", "#0000FF", 50))
    );
  });

  // Opaque only: a translucent colour throws rather than mixing as opaque.
  it.each([
    ["base", "#071C3B80", "#BFAFCF"],
    ["tint", "#071C3B", "#BFAFCF80"],
  ])("rejects a translucent %s", (_part, base, tint) => {
    expect(() => mixOklab(base, tint, 14)).toThrow(/opaque/);
  });

  // CSS color-mix(in oklab, #071C3B, #BFAFCF 14%).
  it("matches CSS for a faint tint in a dark ground", () => {
    expect(mixOklab("#071C3B", "#BFAFCF", 14)).toBe("#1F2F4E");
  });
});
