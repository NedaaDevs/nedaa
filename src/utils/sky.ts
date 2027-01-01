import type { ColorSchemeName } from "react-native";

import {
  BRIGHTNESS,
  NEDAA_DARK,
  NEDAA_LIGHT,
  NIGHT_TINTS,
  type Brightness,
} from "@/constants/Palette";
import { PHASE, type Phase } from "@/constants/Phase";
import {
  ADAPTIVE_SWATCH_WEIGHT,
  ASR_LIGHT,
  BODY_RADIUS,
  CELESTIAL_BODY,
  DARK_SKY,
  LIGHT_SKY,
  SKY_ARC,
  STATUS_BAR_FADE,
  type CelestialBody,
  type SkyDisc,
  type SkyEllipse,
  type SkyStop,
} from "@/constants/Sky";
import { AppMode } from "@/enums/app";
import { isDarkMode } from "@/utils/appearance";
import type { CelestialPosition } from "@/utils/celestial";

export type SceneStop = { offset: number; color: string };
export type SceneLinear = { angle: number; stops: SceneStop[] };

/** Everything the sky paints, back to front; `null` where a layer is absent. */
export type SkyScene = {
  /** Equal keys paint the same sky, so only a new key crossfades. */
  key: string;
  underlay: string;
  base: SceneLinear;
  /** A phase's own light, fixed on the reading-end side. */
  light: SkyEllipse | null;
  /** The light under the sun, moving with it. */
  glow: SkyEllipse | null;
  horizon: SkyEllipse | null;
  sun: typeof LIGHT_SKY.sun | null;
  moon: typeof DARK_SKY | null;
  edgeWash: SceneStop[] | null;
};

const PALETTE = { [BRIGHTNESS.LIGHT]: NEDAA_LIGHT, [BRIGHTNESS.DARK]: NEDAA_DARK } as const;

const hasDayBase = (phase: Phase): phase is keyof typeof LIGHT_SKY.phaseBase =>
  phase in LIGHT_SKY.phaseBase;

const hasNightTint = (phase: Phase): phase is keyof typeof NIGHT_TINTS => phase in NIGHT_TINTS;

const PLAIN_KEY = "plain";

const hexStops = (stops: readonly SkyStop[]): SceneStop[] =>
  stops.map(({ offset, color }) => ({ offset, color: color.hex }));

/** The day's base: the phase's own daylight, else the plain sky. */
const dayBase = (phase: Phase | undefined): SceneLinear => ({
  angle: LIGHT_SKY.baseAngle,
  stops: hexStops(phase && hasDayBase(phase) ? LIGHT_SKY.phaseBase[phase] : LIGHT_SKY.base),
});

/** The night's base: the surface, running into the phase's tint where it has one. */
const nightBase = (phase: Phase | undefined): SceneLinear => {
  const surface = NEDAA_DARK.surface.hex;
  const tint = phase && hasNightTint(phase) ? NIGHT_TINTS[phase] : null;
  return {
    angle: tint?.angle ?? 180,
    stops: [
      { offset: 0, color: surface },
      { offset: 1, color: tint?.to ?? surface },
    ],
  };
};

export const skyScene = (brightness: Brightness, phase: Phase | undefined): SkyScene => {
  const light = brightness === BRIGHTNESS.LIGHT;
  const phaseLight = phase === PHASE.ASR ? ASR_LIGHT[brightness] : null;
  const ownBase = phase !== undefined && (light ? hasDayBase(phase) : hasNightTint(phase));
  /** The phase paints a sky of its own, so it keys its own crossfade. */
  const ownSky = ownBase || phaseLight !== null;

  return {
    key: `${brightness}:${ownSky ? phase : PLAIN_KEY}`,
    underlay: PALETTE[brightness].bg.hex,
    base: light ? dayBase(phase) : nightBase(phase),
    light: phaseLight,
    glow: light && !ownBase ? LIGHT_SKY.glow : null,
    horizon: light ? LIGHT_SKY.horizon : null,
    sun: light ? LIGHT_SKY.sun : null,
    moon: light ? null : DARK_SKY,
    edgeWash: light ? hexStops(LIGHT_SKY.edgeWash) : null,
  };
};

/** The sky a mode paints: its brightness, tinted by phase in Adaptive only. */
export const skySceneFor = (
  mode: AppMode,
  systemScheme: ColorSchemeName | null | undefined,
  phase: Phase | undefined
): SkyScene =>
  skyScene(
    isDarkMode(mode, systemScheme, phase) ? BRIGHTNESS.DARK : BRIGHTNESS.LIGHT,
    mode === AppMode.ADAPTIVE ? phase : undefined
  );

/** One strip of a mode's swatch, as wide as its share of the weights. */
export type SwatchBand = { scene: SkyScene; weight: number; bodies: boolean };

/**
 * A mode drawn small: a fixed mode as its sky, System as dark beside light,
 * Adaptive as every phase in the day's order, its sun in the day band alone.
 */
export const skySwatchFor = (mode: AppMode): readonly SwatchBand[] => {
  switch (mode) {
    case AppMode.SYSTEM:
      return [AppMode.DARK, AppMode.LIGHT].map((fixed) => ({
        scene: skySceneFor(fixed, null, undefined),
        weight: 1,
        bodies: true,
      }));
    case AppMode.ADAPTIVE:
      return Object.values(PHASE).map((phase) => ({
        scene: skySceneFor(mode, null, phase),
        weight: ADAPTIVE_SWATCH_WEIGHT[phase],
        bodies: phase === PHASE.DAY,
      }));
    default:
      return [{ scene: skySceneFor(mode, null, undefined), weight: 1, bodies: true }];
  }
};

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The sky's colour at the horizon: a phase's light, else the base's foot. */
export const sceneHorizon = ({ base, light }: SkyScene) =>
  (light ? light.stops[light.stops.length - 1].color.hex : base.stops[base.stops.length - 1].color)
    .slice(0, 7)
    .toUpperCase();

/** The horizon colour of the live scene, else of the plain sky. */
export const horizonOf = (scene: SkyScene | undefined, brightness: Brightness) =>
  sceneHorizon(scene ?? skyScene(brightness, undefined));

/** An `#RRGGBBAA` colour laid over an opaque one, as one opaque `#RRGGBB`. */
export const flattenOver = (top: string, bottom: string) => {
  const alpha = top.length === 9 ? parseInt(top.slice(7), 16) / 255 : 1;
  const under = channels(bottom);
  return `#${channels(top)
    .map((c, i) => Math.floor(c * alpha + under[i] * (1 - alpha)))
    .map((c) => c.toString(16).padStart(2, "0").toUpperCase())
    .join("")}`;
};

/** A blurred disc: solid to `solidUntil` of `radius`, then clear. */
export const fadedDisc = (diameter: number, fade: number) => {
  const radius = diameter / 2 + fade;
  return { radius, solidUntil: (diameter / 2 - fade) / radius };
};

const pct = (fraction: number) => `${Number((fraction * 100).toFixed(2))}%`;

const stopList = (stops: readonly SceneStop[]) =>
  stops.map(({ offset, color }) => `${color} ${pct(offset)}`).join(", ");

/** The colour at zero alpha, so a fade never passes through another hue. */
const clear = (hex: string) => `${hex.slice(0, 7)}00`;

// Two equal radii: RN's parser drops the token after a lone size.
const circleAt = (radius: number, cx: number, cy: number, stops: string) =>
  `radial-gradient(${radius}px ${radius}px at ${cx}px ${cy}px, ${stops})`;

/** The centre of a disc pinned past the top-right corner. */
const centreOf = ({ diameter, top, right }: SkyDisc, width: number) => ({
  cx: width - right - diameter / 2,
  cy: top + diameter / 2,
});

const blurredDisc = (cx: number, cy: number, diameter: number, fade: number, hex: string) => {
  const { radius, solidUntil } = fadedDisc(diameter, fade);
  return circleAt(radius, cx, cy, `${hex} 0%, ${hex} ${pct(solidUntil)}, ${clear(hex)} 100%`);
};

/** An ellipse sized to the box, centred at (x, y) in points. */
const ellipseAt = (
  { rx, ry, stops }: SkyEllipse,
  x: number,
  y: number,
  width: number,
  height: number
) =>
  `radial-gradient(${rx * width}px ${ry * height}px at ${x}px ${y}px, ${stopList(hexStops(stops))})`;

/** The arc's highest centre: where the prototype draws the sun. */
const ARC_PEAK = LIGHT_SKY.sun.disc.top + LIGHT_SKY.sun.disc.diameter / 2;

/** A body's centre `progress` along its arc, rising at the reading start. */
export const arcCentre = (progress: number, width: number, height: number, isRTL: boolean) => {
  const across = SKY_ARC.start + (SKY_ARC.end - SKY_ARC.start) * progress;
  const horizonY = SKY_ARC.horizon * height;
  return {
    cx: (isRTL ? 1 - across : across) * width,
    cy: horizonY - (horizonY - ARC_PEAK) * Math.sin(Math.PI * progress),
  };
};

/** The widths of the columns the system keeps beside the page, over the sky. */
export type SkySides = { left: number; right: number };
const NO_SIDES: SkySides = { left: 0, right: 0 };

/**
 * The wider side inset, such as a camera column, in the sky's own points. An even pair of insets is
 * a turned phone's: its camera sits mid-edge, clear of the corners.
 */
export const sideColumns = (
  insets: SkySides,
  windowWidth: number,
  sky: { x: number; width: number }
): SkySides => {
  const beyond = windowWidth - (sky.x + sky.width);
  return {
    left: insets.left > insets.right ? Math.max(0, insets.left - sky.x) : 0,
    right: insets.right > insets.left ? Math.max(0, insets.right - beyond) : 0,
  };
};

/** Spreads what lies past `limit`, up to `from`, so that it ends at `to`. */
const spreadPast = (cx: number, limit: number, from: number, to: number) =>
  limit + ((cx - limit) * (to - limit)) / (from - limit);

/**
 * An arc's centre across a window with side columns: in the room between them until the
 * disc meets its edge, then on past it, so the body still rises and sets off screen.
 */
const acrossSides = (inRoom: number, radius: number, width: number, { left, right }: SkySides) => {
  const room = width - left - right;
  const cx = left + inRoom;
  const first = left + radius;
  if (cx < first) {
    return spreadPast(cx, first, left + SKY_ARC.start * room, SKY_ARC.start * width);
  }
  const last = width - right - radius;
  if (cx > last) {
    return spreadPast(cx, last, left + SKY_ARC.end * room, SKY_ARC.end * width);
  }
  return cx;
};

/**
 * A body's disc centre: on its arc while the body is up, else its corner. With
 * `clearTop`, the status bar's bottom edge, the disc never rises above it. With `sides`,
 * the corner is clear of the side columns, and the arc crosses them only at its low ends.
 */
export const bodyCentre = (
  body: CelestialBody,
  disc: SkyDisc,
  width: number,
  height: number,
  isRTL: boolean,
  position?: CelestialPosition,
  clearTop = 0,
  sides: SkySides = NO_SIDES
) => {
  const room = width - sides.left - sides.right;
  const radius = BODY_RADIUS[body];
  const onArc = position?.body === body;
  const { cx, cy } = onArc
    ? arcCentre(position.progress, room, height, isRTL)
    : centreOf(disc, room);
  return {
    cx: onArc ? acrossSides(cx, radius, width, sides) : sides.left + cx,
    cy: Math.max(cy, clearTop + radius),
  };
};

/** The scene's layers, front first: the order `skyBackgroundImage` paints them in. */
export const SKY_LAYERS = [
  "edgeWash",
  "moon",
  "horizon",
  "glow",
  "light",
  "base",
] as const satisfies readonly (keyof SkyScene)[];
export type SkyLayer = (typeof SKY_LAYERS)[number];

/** The moon's two discs, front first. */
export const MOON_DISCS = ["moon", "halo"] as const;
export type MoonDisc = (typeof MOON_DISCS)[number];

// The scene as one CSS gradient list, front layer first, sized to the box.
// A disc follows its arc while its body is up; else it rests in its corner.
export const skyBackgroundImage = (
  scene: SkyScene,
  width: number,
  height: number,
  isRTL: boolean,
  celestial?: CelestialPosition,
  sides?: SkySides
): string => {
  const { base, light, glow, horizon, sun, moon, edgeWash } = scene;
  const onArc = (body: CelestialBody, disc: SkyDisc) =>
    bodyCentre(body, disc, width, height, isRTL, celestial, 0, sides);

  const moonDiscs = (sky: NonNullable<SkyScene["moon"]>) => {
    const { cx, cy } = onArc(CELESTIAL_BODY.MOON, sky.moon.disc);
    const { moon: disc, moonHalo: halo, edgeFade } = sky;
    const discs: Record<MoonDisc, string> = {
      moon: blurredDisc(cx, cy, disc.disc.diameter, edgeFade, disc.color.hex),
      halo: blurredDisc(
        cx + halo.dx,
        cy + halo.dy,
        disc.disc.diameter + 2 * halo.spread,
        edgeFade,
        halo.color.hex
      ),
    };
    return MOON_DISCS.map((name) => discs[name]);
  };
  // The glow keeps its offset from the sun, so it moves wherever the sun goes.
  const sunShift = { dx: 0, dy: 0 };
  if (sun) {
    const { cx, cy } = onArc(CELESTIAL_BODY.SUN, sun.disc);
    const rest = centreOf(sun.disc, width);
    [sunShift.dx, sunShift.dy] = [cx - rest.cx, cy - rest.cy];
  }
  const placed = (ellipse: SkyEllipse | null, { dx, dy }: { dx: number; dy: number }) =>
    ellipse
      ? [ellipseAt(ellipse, ellipse.cx * width + dx, ellipse.cy * height + dy, width, height)]
      : [];
  const across = (cx: number) => (isRTL ? 1 - cx : cx);

  const drawn: Record<SkyLayer, string[]> = {
    edgeWash: edgeWash ? [`linear-gradient(${isRTL ? 270 : 90}deg, ${stopList(edgeWash)})`] : [],
    moon: moon ? moonDiscs(moon) : [],
    horizon: placed(horizon, { dx: 0, dy: 0 }),
    glow: placed(glow, sunShift),
    light: light
      ? [ellipseAt(light, across(light.cx) * width, light.cy * height, width, height)]
      : [],
    base: [`linear-gradient(${base.angle}deg, ${stopList(base.stops)})`],
  };

  return SKY_LAYERS.flatMap((layer) => drawn[layer]).join(", ");
};

export type WindowRect = { x: number; y: number; width: number; height: number };

/** Whether a disc at (cx, cy) touches any of the boxes. */
export const discOverlaps = (
  cx: number,
  cy: number,
  radius: number,
  boxes: readonly WindowRect[]
) =>
  boxes.some(({ x, y, width, height }) => {
    const nearestX = Math.min(Math.max(cx, x), x + width);
    const nearestY = Math.min(Math.max(cy, y), y + height);
    return (cx - nearestX) ** 2 + (cy - nearestY) ** 2 <= radius ** 2;
  });

/** The parts of the boxes below `line`. */
export const belowLine = (boxes: readonly WindowRect[], line: number): WindowRect[] =>
  boxes
    .filter(({ y, height }) => y + height > line)
    .map((box) => (box.y >= line ? box : { ...box, y: line, height: box.y + box.height - line }));

/** Content under the status bar: hidden, then fading in over the ramp. */
export type StatusBarFade = { hidden: number; ramp: number };

type StatusBarEdge = { insetTop: number; reduceTransparency: boolean };

// The fade ends at the inset, where content rests fully drawn.
export const statusBarFade = ({ insetTop, reduceTransparency }: StatusBarEdge): StatusBarFade => {
  const hidden = reduceTransparency ? insetTop : insetTop * STATUS_BAR_FADE.hiddenShare;
  return { hidden, ramp: insetTop - hidden };
};

/** Android's fading edge: nothing hidden outright, one ramp to the inset. */
export const statusBarEdgeFade = (insetTop: number): StatusBarFade => ({
  hidden: 0,
  ramp: insetTop,
});

// Only a mask's alpha counts: content shows where the mask is opaque.
const MASK_SHOWN = "#000000";

/** A mask clear down to the hidden line, then opaque from the ramp's end. */
export const statusBarMaskImage = ({ hidden, ramp }: StatusBarFade) =>
  `linear-gradient(180deg, ${clear(MASK_SHOWN)} ${hidden}px, ${MASK_SHOWN} ${hidden + ramp}px)`;
