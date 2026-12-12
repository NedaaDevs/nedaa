// What the app paints, checked against the design system's own files.
// Reads the JSON itself, apart from DesignSystem.ts, the reader under test.
import dark from "@nedaa/design-system/theme/dark.json";
import light from "@nedaa/design-system/theme/light.json";

import config from "../../../tamagui.config";
import { FIELD_PAINT } from "@/components/ui/input/paint";
import {
  BRIGHTNESS,
  COLOR_TOKENS,
  NIGHT_TINTS,
  PALETTE_KEYS,
  type Brightness,
  type ColorToken,
} from "@/constants/Palette";
import { PHASE } from "@/constants/Phase";
import { PLAIN_SKY } from "@/constants/DesignSystem";
import {
  MOON_DISCS,
  SKY_LAYERS,
  skyScene,
  type MoonDisc,
  type SceneStop,
  type SkyLayer,
  type SkyScene,
} from "@/utils/sky";
import type { SkyEllipse } from "@/constants/Sky";

const PACKAGE = { [BRIGHTNESS.LIGHT]: light, [BRIGHTNESS.DARK]: dark } as const;

const SKY_PREFIX = "sky.";
/** Wide skies are drawn by the website only. */
const WIDE_SKY_PREFIX = "sky.wide.";

/** Each app sky the package declares, with its phase; plain has none. */
const SKIES = Object.keys(light.semantic)
  .filter((key) => key.startsWith(SKY_PREFIX) && !key.startsWith(WIDE_SKY_PREFIX))
  .map((key) => [key, Object.values(PHASE).find((phase) => SKY_PREFIX + phase === key)] as const);

/** Pinned apart from PALETTE_KEYS, so a token mapped to the wrong key fails. */
const PINNED: Record<Brightness, Partial<Record<ColorToken, string>>> = {
  [BRIGHTNESS.LIGHT]: {
    bg: "#D8EBF6",
    fg: "#081D36",
    surface: "#E7F9FFE6",
    surfaceGlass: "#E7F9FFA8",
    accent: "#005372",
    accentText: "#00354B",
    border: "#A1C4D5",
    fieldBorder: "#698CA0",
    danger: "#A13834",
    warn: "#6F4606",
    warnTint: "#6F460624",
    success: "#175A35",
  },
  [BRIGHTNESS.DARK]: {
    bg: "#000103",
    fg: "#DCEAF2",
    surface: "#071C3B",
    surfaceGlass: "#0D23469E",
    accent: "#DBBB56",
    accentText: "#DBBB56",
    border: "#2D415D",
    fieldBorder: "#536B85",
    danger: "#ED8C80",
    warn: "#D9AC5E",
    warnTint: "#D9AC5E24",
    success: "#4ABBA1",
  },
};

/** Each token's package key, typed apart from PALETTE_KEYS. */
const KEYED: Partial<Record<ColorToken, string>> = {
  hairline: "color.hairline",
  surfaceFloat: "color.surface-float",
  highlight: "color.highlight",
  accentGlow: "color.accent-glow",
  pressed: "color.pressed",
  accentTint: "color.accent-tint",
  quietTint: "color.quiet-tint",
  warn: "color.warn",
  warnTint: "color.warn-tint",
};

const BRIGHTNESSES = Object.values(BRIGHTNESS);

const DARK_SEMANTIC: Record<string, unknown> = dark.semantic;

const stops = (list: readonly SceneStop[]) => list.map(({ color, offset }) => [color, offset]);

const ellipse = ({ cx, cy, rx, ry, stops: list }: SkyEllipse) => ({
  type: "ellipse",
  cx,
  cy,
  rx,
  ry,
  stops: list.map(({ color, offset }) => [color.hex, offset]),
});

/** A scene in the package's layer form, back to front, as the app paints it. */
const asLayers = (scene: SkyScene) => {
  const { underlay, base, light: own, glow, horizon, edgeWash, moon } = scene;
  const flat = base.stops.every(({ color }) => color === base.stops[0].color);
  const discs = (sky: NonNullable<SkyScene["moon"]>) => {
    const { disc, color } = sky.moon;
    const radius = disc.diameter / 2;
    const [right, top] = [disc.right + radius, disc.top + radius];
    const { dx, dy, spread, color: halo } = sky.moonHalo;
    const fade = sky.edgeFade;
    const shapes: Record<MoonDisc, object> = {
      moon: { type: "disc", right, top, radius, fade, color: color.hex },
      halo: {
        type: "disc",
        right: right - dx,
        top: top + dy,
        radius: radius + spread,
        fade,
        color: halo.hex,
      },
    };
    return MOON_DISCS.toReversed().map((name) => shapes[name]);
  };
  const drawn: Record<SkyLayer, object[]> = {
    base: [
      flat
        ? { type: "fill", color: base.stops[0].color }
        : { type: "linear", angle: base.angle, stops: stops(base.stops) },
    ],
    light: own ? [ellipse(own)] : [],
    glow: glow ? [ellipse(glow)] : [],
    horizon: horizon ? [ellipse(horizon)] : [],
    moon: moon ? discs(moon) : [],
    edgeWash: edgeWash ? [{ type: "wash", stops: stops(edgeWash) }] : [],
  };
  return [
    { type: "fill", color: underlay },
    ...SKY_LAYERS.toReversed().flatMap((layer) => drawn[layer]),
  ];
};

describe.each(BRIGHTNESSES)("%s theme against the design system", (brightness: Brightness) => {
  const theme = config.themes[brightness];
  const semantic: Record<string, unknown> = PACKAGE[brightness].semantic;
  const component: Record<string, unknown> = PACKAGE[brightness].component;

  it.each(COLOR_TOKENS)("paints $%s as its package colour", (token) => {
    expect(theme[token].val).toBe(semantic[PALETTE_KEYS[token]]);
  });

  it.each(Object.entries(PINNED[brightness]))("paints $%s as %s", (token, hex) => {
    expect(theme[token as ColorToken].val).toBe(hex);
  });

  it.each(Object.entries(KEYED))("reads $%s from %s", (token, key) => {
    expect(theme[token as ColorToken].val).toBe(semantic[key]);
  });

  // Only plain has no phase; any other unmatched sky is one the app lacks.
  it("matches every package sky but the plain one to a phase", () => {
    const unmatched = SKIES.filter(([, phase]) => phase === undefined).map(([key]) => key);
    expect(unmatched).toEqual([PLAIN_SKY]);
  });

  it.each(SKIES)("draws %s as the package layers", (key, phase) => {
    expect(semantic[key]).toHaveProperty("layers", asLayers(skyScene(brightness, phase)));
  });

  it.each([
    ["FILL", "input.fill"],
    ["EDGE", "input.edge"],
    ["FOCUS", "input.focus-ring"],
  ] as const)("paints a text field's %s as %s", (part, key) => {
    expect(theme[FIELD_PAINT[part]].val).toBe(component[key]);
  });
});

describe.each(Object.entries(NIGHT_TINTS))("the %s night tint", (phase, { angle, to }) => {
  // Stops run 0 to 1, so the stop at 1 is the last.
  it("runs at its package angle toward its last stop", () => {
    const linear = expect.objectContaining({ angle, stops: expect.arrayContaining([[to, 1]]) });
    expect(DARK_SEMANTIC[SKY_PREFIX + phase]).toHaveProperty(
      "layers",
      expect.arrayContaining([linear])
    );
  });
});
