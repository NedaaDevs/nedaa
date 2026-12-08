import { BRIGHTNESS, NEDAA_DARK, NEDAA_LIGHT, type PaletteEntry } from "@/constants/Palette";
import { ASR_LIGHT, DARK_SKY, LIGHT_SKY, type SkyStop } from "@/constants/Sky";
import { oklchToHex } from "@/test-helpers/oklch";

const isEntry = (value: unknown): value is PaletteEntry =>
  typeof value === "object" && value !== null && "oklch" in value && "hex" in value;

/** Every colour in a sky, labelled by where it sits. */
const colours = (node: unknown, path: string): [string, PaletteEntry][] => {
  if (isEntry(node)) return [[path, node]];
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, child]) => colours(child, `${path}.${key}`));
};

const ALL = [
  ...colours(LIGHT_SKY, "light"),
  ...colours(DARK_SKY, "dark"),
  ...colours(ASR_LIGHT, "asr light"),
];

describe("sky", () => {
  it("reads every colour", () => {
    expect(ALL.length).toBeGreaterThan(15);
  });

  // Each base and every phase's own light: the walk must not skip a new one.
  it.each([
    "light.base.0",
    ...Object.keys(LIGHT_SKY.phaseBase).map((phase) => `light.phaseBase.${phase}.0`),
    ...Object.values(BRIGHTNESS).map((brightness) => `asr light.${brightness}.stops.0`),
  ])("reaches %s", (path) => {
    expect(ALL.map(([at]) => at)).toContainEqual(expect.stringContaining(path));
  });

  it.each(ALL)("%s converts from its oklch source", (_path, entry) => {
    expect(oklchToHex(entry.oklch)).toBe(entry.hex);
  });

  it.each<readonly [string, readonly SkyStop[]]>([
    ["base", LIGHT_SKY.base],
    ["glow", LIGHT_SKY.glow.stops],
    ["horizon", LIGHT_SKY.horizon.stops],
    ["edge wash", LIGHT_SKY.edgeWash],
    ...Object.entries(LIGHT_SKY.phaseBase).map(
      ([phase, stops]) => [`${phase} base`, stops] as const
    ),
    ...Object.entries(ASR_LIGHT).map(
      ([brightness, light]) => [`${brightness} Asr light`, light.stops] as const
    ),
  ])("%s stops run forward within the gradient", (_name, stops) => {
    const offsets = stops.map((s) => s.offset);

    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(Math.min(...offsets)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
  });
});

// Every day sky is opaque, stop for stop where the plain sky has one.
it.each(Object.entries(LIGHT_SKY.phaseBase))(
  "draws the %s base opaque on the plain stops",
  (_phase, stops) => {
    expect(stops.map((s) => s.offset)).toEqual(LIGHT_SKY.base.map((s) => s.offset));
    expect(stops.every((s) => s.color.hex.length === 7)).toBe(true);
  }
);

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

// Today's date and city sit straight on the sky, in the palette's text colour.
describe("day sky", () => {
  it.each(LIGHT_SKY.base.map((s) => [s.color.hex]))("keeps title text readable on %s", (hex) => {
    expect(contrast(NEDAA_LIGHT.fg.hex, hex)).toBeGreaterThanOrEqual(4.5);
  });

  // The Gregorian date and the city are muted, but still text.
  it.each(LIGHT_SKY.base.map((s) => [s.color.hex]))("keeps muted text readable on %s", (hex) => {
    expect(contrast(NEDAA_LIGHT.mutedSky.hex, hex)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps muted text readable on the night sky", () => {
    expect(contrast(NEDAA_DARK.mutedSky.hex, NEDAA_DARK.surface.hex)).toBeGreaterThanOrEqual(4.5);
  });
});
