// The sky, read from the design system's layers. Positions and radii are
// fractions of the screen box; sizes are points.

import {
  DESIGN_DARK,
  DESIGN_LIGHT,
  layerOf,
  layersOf,
  PLAIN_SKY,
  type DesignStop,
  type LayerOf,
  type SkyKey,
} from "@/constants/DesignSystem";
import { BRIGHTNESS, type Brightness, type Colour, type PaletteEntry } from "@/constants/Palette";
import { PHASE, type Phase } from "@/constants/Phase";

export type SkyStop = { readonly offset: number; readonly color: Colour };

/** An ellipse at (cx, cy) with radii (rx, ry), as fractions of the box. */
export type SkyEllipse = {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly stops: readonly SkyStop[];
};

/** A disc pinned past the top-right corner, partly off screen. */
export type SkyDisc = {
  readonly diameter: number;
  readonly top: number;
  readonly right: number;
};

const stopsOf = (stops: readonly DesignStop[]): readonly SkyStop[] =>
  stops.map(([hex, offset]) => ({ offset, color: { hex } }));

const ellipseOf = ({ cx, cy, rx, ry, stops }: LayerOf<"ellipse">): SkyEllipse => ({
  cx,
  cy,
  rx,
  ry,
  stops: stopsOf(stops),
});

const PLAIN_BASE = layerOf(DESIGN_LIGHT, PLAIN_SKY, "linear");

/** Back to front: the light under the sun, then the horizon over it. */
const [PLAIN_GLOW, PLAIN_HORIZON] = layersOf(DESIGN_LIGHT, PLAIN_SKY, "ellipse", 2);

const dayBaseOf = (key: SkyKey) => stopsOf(layerOf(DESIGN_LIGHT, key, "linear").stops);

/** Back to front: the wider, fainter halo, then the moon's disc over it. */
const [HALO, MOON] = layersOf(DESIGN_DARK, PLAIN_SKY, "disc", 2);

/** The moon's resting disc; the sun rests in the same place. */
const BODY_REST = {
  diameter: MOON.radius * 2,
  top: MOON.top - MOON.radius,
  right: MOON.right - MOON.radius,
} as const;

export const LIGHT_SKY = {
  /** Daylight, top to bottom: deep enough for a white sun to stand out. */
  base: stopsOf(PLAIN_BASE.stops),
  /** Every day base runs at this angle. */
  baseAngle: PLAIN_BASE.angle,
  /** Each tinted phase's own daylight, on the plain sky's stops. */
  phaseBase: {
    [PHASE.DAWN]: dayBaseOf("sky.dawn"),
    [PHASE.ASR]: dayBaseOf("sky.asr"),
    [PHASE.MAGHRIB]: dayBaseOf("sky.maghrib"),
  },
  /** Warm light spread under the sun. */
  glow: ellipseOf(PLAIN_GLOW),
  /** Cool light rising from the bottom-left corner. */
  horizon: ellipseOf(PLAIN_HORIZON),
  /** Where the sun rests while the moon is up; the package has no sun layer. */
  sun: { disc: BODY_REST },
  /** Tints both side edges, the first stop at the reading-start edge. */
  edgeWash: stopsOf(layerOf(DESIGN_LIGHT, PLAIN_SKY, "wash").stops),
} as const;

/** Asr's gold light, low on the reading-end side; fixed, not following the sun. */
export const ASR_LIGHT: Record<Brightness, SkyEllipse> = {
  // Back to front: Asr's own light, then the horizon.
  [BRIGHTNESS.LIGHT]: ellipseOf(layersOf(DESIGN_LIGHT, "sky.asr", "ellipse", 2)[0]),
  // Lit, not mixed: gold mixed into the navy greys it.
  [BRIGHTNESS.DARK]: ellipseOf(layerOf(DESIGN_DARK, "sky.asr", "ellipse")),
};

export const DARK_SKY = {
  /** A soft-edged disc where the light sky has its sun. */
  moon: {
    disc: BODY_REST,
    color: { hex: MOON.color },
  },
  /** A wider, fainter disc offset down and toward the start of the moon. */
  moonHalo: {
    dx: MOON.right - HALO.right,
    dy: HALO.top - MOON.top,
    spread: HALO.radius - MOON.radius,
    color: { hex: HALO.color },
  },
  /** How far each disc's edge fades, in points either side of it. */
  edgeFade: MOON.fade,
} as const;

/** A sun or moon behind text fades to this, so the text stays legible. */
export const BODY_BEHIND_TEXT = { opacity: 0.4 } as const;

/** Content under the status bar is hidden over this share, then fades in. */
export const STATUS_BAR_FADE = { hiddenShare: 0.65 } as const;

export const CELESTIAL_BODY = { SUN: "sun", MOON: "moon" } as const;
export type CelestialBody = (typeof CELESTIAL_BODY)[keyof typeof CELESTIAL_BODY];

/** The path the sun and moon travel, as fractions of the box. */
export const SKY_ARC = {
  /** Just past the reading-start edge, so a body rises from off screen. */
  start: -0.06,
  /** Just past the reading-end edge. */
  end: 1.06,
  /** The height a body rises from and sets to. */
  horizon: 0.36,
} as const;

const colour = (oklch: string, hex: string): PaletteEntry => ({ oklch, hex });

const WHITE = colour("oklch(100% 0 0)", "#FFFFFF");

/** The sun: a white core in a wide bloom, with faint rays that turn slowly. */
export const SUN_GLYPH = {
  colour: WHITE,
  /** Radius of the blown-out core, in points. */
  core: 30,
  /** Radius of the bloom that lightens the sky around the sun. */
  bloom: 170,
  /** The bloom's falloff: offset along the radius, then opacity. */
  bloomStops: [
    [0, 0.95],
    [0.12, 0.45],
    [0.32, 0.12],
    [1, 0],
  ],
  /** The bloom sits behind text, so it is drawn at this share of its stops. */
  bloomStrength: 0.62,
  rays: {
    /** Each ray's length in turn, so they do not read as a regular star. */
    lengths: [135, 90, 115, 80, 105, 135, 90, 115, 80, 105],
    /** Half the angle a ray spans, in degrees. */
    halfAngle: 5,
    /** Offset of the first ray from straight right, in degrees. */
    offset: 9,
  },
  /** One full turn of the rays. */
  spinMs: 120_000,
} as const;

/** The moon: silver, with soft seas and a bright rim on its lit limb. */
export const MOON_GLYPH = {
  radius: 22,
  /** The face, brightest toward the lit limb. */
  face: {
    light: colour("oklch(98.5% 0.004 250)", "#F8FAFD"),
    edge: colour("oklch(85% 0.022 252)", "#C4CFDC"),
  },
  /** Seas as ellipses (dx, dy, rx, ry), in fractions of the radius. */
  seas: [
    [-0.27, -0.27, 0.32, 0.25],
    [0.23, 0.18, 0.27, 0.2],
    [-0.18, 0.41, 0.18, 0.15],
  ],
  sea: colour("oklch(68% 0.03 262)", "#8E99AB"),
  seaOpacity: 0.28,
  rim: { colour: WHITE, stroke: 0.9, opacity: 0.6 },
  /** The unlit part, so the whole body still reads behind a thin crescent. */
  earthshine: 0.1,
  /** A pale light around the moon, stronger the more of it is lit. */
  halo: { colour: colour("oklch(92.5% 0.018 250)", "#DEE7F2"), reach: 2.8, dim: 0.1, bright: 0.36 },
  /** How far a young moon tilts its lit limb toward the sun below the horizon. */
  tiltDegrees: 38,
} as const;

/** The radius of each body's disc, which a status bar must leave clear. */
export const BODY_RADIUS = {
  [CELESTIAL_BODY.SUN]: SUN_GLYPH.core,
  [CELESTIAL_BODY.MOON]: MOON_GLYPH.radius,
} as const satisfies Record<CelestialBody, number>;

/** Each phase's share of the Adaptive swatch, from the Appearance design. */
export const ADAPTIVE_SWATCH_WEIGHT: Record<Phase, number> = {
  [PHASE.DAWN]: 20,
  [PHASE.DAY]: 27,
  [PHASE.ASR]: 20,
  [PHASE.MAGHRIB]: 17,
  [PHASE.NIGHT]: 16,
};

/** Where a sky swatch is drawn: a mode's row, a card's lead, or a button. */
export const SKY_SWATCH_SIZE = {
  CHOICE: "choice",
  CARD: "card",
  BUTTON: "button",
} as const;

export type SkySwatchSize = (typeof SKY_SWATCH_SIZE)[keyof typeof SKY_SWATCH_SIZE];
