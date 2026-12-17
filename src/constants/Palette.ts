/**
 * The colour palette: each token names the design system colour it reads.
 * App-only colours below carry their oklch source beside the hex.
 */

import {
  DESIGN_DARK,
  DESIGN_LIGHT,
  designColour,
  layerOf,
  type ColourKey,
  type DesignTheme,
  type SkyKey,
} from "@/constants/DesignSystem";
import { PHASE, type Phase } from "@/constants/Phase";
import { PLACE_HERO_TONE, type PlaceHeroTone } from "@/constants/PlaceHero";

/** A colour as stylesheets read it; React Native cannot parse oklch. */
export type Colour = { readonly hex: string };

/** An app-only colour, with the oklch its hex is derived from. */
export type PaletteEntry = Colour & { readonly oklch: string };

/** Each palette token and the design system colour it reads. */
export const PALETTE_KEYS = {
  bg: "color.ground",
  surface: "color.surface-field",
  surface2: "color.surface-lifted",
  /** A row or field lifted inside a sheet. */
  surface2Soft: "color.surface-lifted-soft",
  /** `surface2` thinned for a panel nested inside a sheet. */
  panel: "color.panel",
  /** A sheet or bar over any sky; opaque, so nothing shows through. */
  raised: "color.surface-raised",
  shadow: "color.shadow",
  fg: "color.ink",
  muted: "color.ink-muted",
  /** Muted text on the deeper day sky, where `muted` falls to 3:1. */
  mutedSky: "color.ink-muted-on-sky",
  /** Row separators and inset rings; resting surfaces draw this, not `border`. */
  hairline: "color.hairline",
  /** A resting card or list group. */
  surfaceGlass: "color.surface",
  /** Tab bar, toast, floating control and sheet header. */
  surfaceFloat: "color.surface-float",
  /** The 1px inner top edge that catches light. */
  highlight: "color.highlight",
  /** Shadow colour of the next-prayer card and the primary button. */
  accentGlow: "color.accent-glow",
  /** Quiet control edges, under 3:1: never the focus ring. */
  border: "color.border",
  /** A text field's edge: 3:1 on the field over every sky. */
  fieldBorder: "color.field-border",
  accent: "color.accent",
  accentSoft: "color.accent-soft",
  /** Outline of a chosen pill: the accent at half strength. */
  accentEdge: "color.accent-edge",
  /** A faint accent ring, e.g. round a hero icon. */
  accentLine: "color.accent-line",
  /** The app dimmed behind a sheet. */
  scrim: "color.scrim",
  success: "color.success",
  warn: "color.warn",
  danger: "color.danger",
  bar: "color.bar",
  // Switch track while off, sheet handle, switch thumb.
  track: "color.track",
  handle: "color.handle",
  thumb: "color.thumb",
  /** A pressed row's wash. */
  pressed: "color.pressed",
  /** The tinted square behind a row's accent glyph. */
  tile: "color.tile",
  /** An accent pill's fill. */
  accentTint: "color.accent-tint",
  /** A quiet pill's fill and the segmented choice's sunken track. */
  quietTint: "color.quiet-tint",
  /** A warn pill's or warn glyph tile's fill. */
  warnTint: "color.warn-tint",
  /** A success glyph tile's fill. */
  successTint: "color.success-tint",
  /** A danger glyph tile's fill. */
  dangerTint: "color.danger-tint",
  /** A danger note's outline. */
  dangerEdge: "color.danger-edge",
  /** A Today prayer card: the surface thinned below `surfaceGlass`. */
  surfaceQuiet: "color.surface-quiet",
  /** The 1pt ring inside the next prayer's card. */
  accentRing: "color.accent-ring",
  /** The accent for words: deep enough for 14pt text on every sky. */
  accentText: "color.accent-text",
  /** The bowl's rim behind its body: the sun's white, the moon's halo. */
  trail: "color.trail",
} as const satisfies Record<string, ColourKey>;

export type ColorToken = keyof typeof PALETTE_KEYS;

export const COLOR_TOKENS = Object.keys(PALETTE_KEYS) as readonly ColorToken[];

type Palette = Record<ColorToken, Colour>;

const isWhole = (palette: Partial<Palette>): palette is Palette =>
  COLOR_TOKENS.every((token) => palette[token] !== undefined);

const paletteOf = (theme: DesignTheme): Readonly<Palette> => {
  const palette: Partial<Palette> = {};
  for (const token of COLOR_TOKENS) {
    palette[token] = { hex: designColour(theme, PALETTE_KEYS[token]) };
  }
  if (!isWhole(palette)) throw new Error(`${theme.theme.name}: palette is missing a token`);
  return palette;
};

export const NEDAA_LIGHT = paletteOf(DESIGN_LIGHT);
export const NEDAA_DARK = paletteOf(DESIGN_DARK);

/**
 * Each 2.x theme key and the palette token that answers it. Both themes read
 * this one table, so a key cannot drift in one brightness only.
 */
export const LEGACY_THEME_KEYS = {
  primary: "accent",
  secondary: "accent",
  accentPrimary: "accent",
  primarySubtle: "accentTint",
  typography: "fg",
  typographySecondary: "muted",
  // The ink on an accent or danger fill: the sky colour, as Button sets it.
  typographyContrast: "bg",
  color: "fg",
  colorHover: "fg",
  colorPress: "fg",
  colorFocus: "fg",
  placeholderColor: "muted",
  background: "bg",
  backgroundSecondary: "raised",
  backgroundPrimary: "raised",
  backgroundElevated: "bar",
  backgroundInteractive: "quietTint",
  backgroundMuted: "quietTint",
  backgroundHover: "pressed",
  backgroundPress: "pressed",
  backgroundActive: "pressed",
  surfaceActive: "pressed",
  backgroundError: "dangerTint",
  warning: "warn",
  backgroundWarning: "warnTint",
  backgroundInfo: "accentTint",
  outline: "hairline",
  outlineSecondary: "hairline",
  borderColor: "hairline",
  borderColorHover: "hairline",
  borderColorPress: "border",
  borderColorFocus: "border",
  borderError: "dangerEdge",
  borderWarning: "warn",
  borderInfo: "accentEdge",
  error: "danger",
  warningSubtle: "warnTint",
  info: "accentText",
  shadowColor: "shadow",
} as const satisfies Record<string, ColorToken>;

export type LegacyThemeKey = keyof typeof LEGACY_THEME_KEYS;

/** A palette's answers to the 2.x theme keys. */
export const legacyThemeKeys = (
  palette: Readonly<Record<ColorToken, Colour>>
): Record<LegacyThemeKey, string> =>
  Object.fromEntries(
    Object.entries(LEGACY_THEME_KEYS).map(([key, token]) => [key, palette[token].hex])
  ) as Record<LegacyThemeKey, string>;

export const BRIGHTNESS = { LIGHT: "light", DARK: "dark" } as const;
export type Brightness = (typeof BRIGHTNESS)[keyof typeof BRIGHTNESS];

/** A night phase's gradient: the dark surface into `to`, at `angle` degrees. */
type NightTint = { angle: number; to: string };

/** A night sky's gradient, read from its last stop. */
const nightTint = (key: SkyKey): NightTint => {
  const { angle, stops } = layerOf(DESIGN_DARK, key, "linear");
  return { angle, to: stops[stops.length - 1][0] };
};

/** The night phases drawn as a gradient. */
export const NIGHT_TINTS = {
  [PHASE.DAWN]: nightTint("sky.dawn"),
  [PHASE.MAGHRIB]: nightTint("sky.maghrib"),
} as const satisfies Partial<Record<Phase, NightTint>>;

/** One gradient stop: a colour and where it sits along the line, in percent. */
type HeroStop = { color: PaletteEntry; at: number };

/** A place hero's paint: its gradient, and the skyline drawn at its foot. */
type HeroPaint = { angle: number; stops: readonly HeroStop[]; skyline: PaletteEntry | Colour };

const HERO_ANGLE = 150;

/** The dark skyline is one shade for every tone. */
const DARK_SKYLINE: Colour = { hex: designColour(DESIGN_DARK, "color.skyline") };
const LIGHT_SKYLINE: Colour = { hex: designColour(DESIGN_LIGHT, "color.skyline") };

// A terrain's far land is the skyline ink set back by `farInk`, then washed
// with the sky's horizon colour at the `wash` alpha; `caps` is its snow.
export const TERRAIN_PAINT: Record<Brightness, { farInk: number; wash: string; caps: string }> = {
  [BRIGHTNESS.LIGHT]: { farInk: 0.55, wash: "59", caps: "#FFFFFF8C" },
  [BRIGHTNESS.DARK]: { farInk: 0.55, wash: "40", caps: "#FFFFFF38" },
};

/** The device's and no place's tints are cool; a chosen city's is warm. */
export const PLACE_HERO_PAINT: Record<PlaceHeroTone, Record<Brightness, HeroPaint>> = {
  [PLACE_HERO_TONE.DEVICE]: {
    light: {
      angle: HERO_ANGLE,
      stops: [
        { color: { oklch: "oklch(91% 0.072 205)", hex: "#A8F0F8" }, at: 0 },
        { color: { oklch: "oklch(80% 0.09 210)", hex: "#72CEDE" }, at: 60 },
        { color: { oklch: "oklch(74% 0.085 214)", hex: "#66B9CC" }, at: 100 },
      ],
      skyline: LIGHT_SKYLINE,
    },
    dark: {
      angle: HERO_ANGLE,
      stops: [
        { color: { oklch: "oklch(30% 0.09 238)", hex: "#00324B" }, at: 0 },
        { color: { oklch: "oklch(24% 0.09 250)", hex: "#00203E" }, at: 60 },
        { color: { oklch: "oklch(20% 0.065 257)", hex: "#021533" }, at: 100 },
      ],
      skyline: DARK_SKYLINE,
    },
  },
  [PLACE_HERO_TONE.CITY]: {
    light: {
      angle: HERO_ANGLE,
      stops: [
        { color: { oklch: "oklch(90% 0.07 77)", hex: "#F9D9AA" }, at: 0 },
        { color: { oklch: "oklch(83% 0.085 50)", hex: "#F5B896" }, at: 53 },
        { color: { oklch: "oklch(72% 0.09 30)", hex: "#D78F83" }, at: 100 },
      ],
      skyline: { oklch: "oklch(42% 0.09 35 / .32)", hex: "#76392A52" },
    },
    dark: {
      angle: HERO_ANGLE,
      stops: [
        { color: { oklch: "oklch(34% 0.075 50)", hex: "#562B0F" }, at: 0 },
        { color: { oklch: "oklch(28% 0.078 36)", hex: "#48170A" }, at: 53 },
        { color: { oklch: "oklch(21% 0.055 28)", hex: "#2D0C09" }, at: 100 },
      ],
      skyline: DARK_SKYLINE,
    },
  },
  [PLACE_HERO_TONE.NONE]: {
    light: {
      angle: HERO_ANGLE,
      stops: [
        { color: { oklch: "oklch(90% 0.052 242)", hex: "#C1E3FE" }, at: 0 },
        { color: { oklch: "oklch(83% 0.065 235)", hex: "#9FCFEC" }, at: 54 },
        { color: { oklch: "oklch(73% 0.078 230)", hex: "#72B1D0" }, at: 100 },
      ],
      skyline: LIGHT_SKYLINE,
    },
    dark: {
      angle: HERO_ANGLE,
      stops: [
        { color: { oklch: "oklch(30% 0.065 246)", hex: "#0C304C" }, at: 0 },
        { color: { oklch: "oklch(25% 0.065 250)", hex: "#03233F" }, at: 54 },
        { color: { oklch: "oklch(20% 0.045 257)", hex: "#08162A" }, at: 100 },
      ],
      skyline: DARK_SKYLINE,
    },
  },
};

/** A ringing screen's ground: its base, and the glow fading to `clear` over it. */
type RingingGround = { base: PaletteEntry | Colour; glow: PaletteEntry; clear: PaletteEntry };

/** The day's sky wash from the top; the night's glow from the upper corner. */
export const RINGING_GROUND: Record<Brightness, RingingGround> = {
  [BRIGHTNESS.LIGHT]: {
    base: NEDAA_LIGHT.bg,
    glow: { oklch: "oklch(74.5% 0.115 246 / .5)", hex: "#6BB3F180" },
    clear: { oklch: "oklch(93% 0.025 230 / 0)", hex: "#D8EBF600" },
  },
  [BRIGHTNESS.DARK]: {
    base: { oklch: "oklch(19% 0.05 256)", hex: "#04142A" },
    glow: { oklch: "oklch(33% 0.12 260 / .6)", hex: "#08317199" },
    clear: { oklch: "oklch(33% 0.12 260 / 0)", hex: "#08317100" },
  },
};
