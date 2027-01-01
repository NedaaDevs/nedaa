import { NATIVE_SCHEME } from "@/constants/Appearance";
import { BRIGHTNESS, NEDAA_DARK, NEDAA_LIGHT, NIGHT_TINTS } from "@/constants/Palette";
import { PHASE } from "@/constants/Phase";
import {
  ADAPTIVE_SWATCH_WEIGHT,
  ASR_LIGHT,
  CELESTIAL_BODY,
  BODY_RADIUS,
  DARK_SKY,
  LIGHT_SKY,
  SKY_ARC,
} from "@/constants/Sky";
import { AppMode } from "@/enums/app";
import { isDarkMode } from "@/utils/appearance";
import processBackgroundImage from "react-native/Libraries/StyleSheet/processBackgroundImage";

import {
  arcCentre,
  belowLine,
  bodyCentre,
  discOverlaps,
  fadedDisc,
  flattenOver,
  MOON_DISCS,
  sceneHorizon,
  sideColumns,
  horizonOf,
  skyBackgroundImage,
  skyScene,
  skySceneFor,
  skySwatchFor,
  statusBarEdgeFade,
  statusBarFade,
  statusBarMaskImage,
  type StatusBarFade,
} from "@/utils/sky";

/** Status-bar heights from the SE to the Dynamic Island phones, in points. */
const INSETS = [20, 47, 54, 59, 62];

describe("statusBarFade", () => {
  it.each(INSETS)("ends the fade at the %s pt line where content rests", (insetTop) => {
    const { hidden, ramp } = statusBarFade({ insetTop, reduceTransparency: false });

    expect(hidden + ramp).toBeCloseTo(insetTop);
  });

  it("hides the top 40 pt of a 62 pt status bar, then fades in over 22", () => {
    const { hidden, ramp } = statusBarFade({ insetTop: 62, reduceTransparency: false });

    expect(hidden).toBeCloseTo(40, 0);
    expect(ramp).toBeCloseTo(22, 0);
  });

  it.each(INSETS)("cuts at the %s pt line under Reduce Transparency", (insetTop) => {
    expect(statusBarFade({ insetTop, reduceTransparency: true })).toEqual({
      hidden: insetTop,
      ramp: 0,
    });
  });

  it("has nothing to hide without a status bar", () => {
    expect(statusBarFade({ insetTop: 0, reduceTransparency: false })).toEqual({
      hidden: 0,
      ramp: 0,
    });
  });
});

describe("statusBarEdgeFade", () => {
  // The classic 24 dp status bar, and a 52 dp one beside a camera cutout.
  it.each([24, 52])("hides nothing outright and ends at the %s dp inset", (insetTop) => {
    expect(statusBarEdgeFade(insetTop)).toEqual({ hidden: 0, ramp: insetTop });
  });
});

describe("statusBarMaskImage", () => {
  const imageOf = (fade: StatusBarFade) => processBackgroundImage(statusBarMaskImage(fade))[0];
  const positionsOf = (fade: StatusBarFade) =>
    imageOf(fade)?.colorStops.map(({ position }) => position);

  it.each(INSETS)("runs down clear to the hidden line, opaque from %s pt", (insetTop) => {
    const fade = statusBarFade({ insetTop, reduceTransparency: false });
    const image = imageOf(fade);

    expect(image).toMatchObject({ type: "linear-gradient", direction: { value: 180 } });
    expect(positionsOf(fade)).toEqual([fade.hidden, fade.hidden + fade.ramp]);
    expect(image?.colorStops.map(({ color }) => (color >>> 24) / 255)).toEqual([0, 1]);
  });

  it.each(INSETS)("cuts in one step at %s pt under Reduce Transparency", (insetTop) => {
    const fade = statusBarFade({ insetTop, reduceTransparency: true });

    expect(positionsOf(fade)).toEqual([insetTop, insetTop]);
  });
});

describe("belowLine", () => {
  const LINE = 40;
  const box = (y: number, height: number) => ({ x: 8, y, width: 100, height });

  it("keeps a box below the line whole", () => {
    expect(belowLine([box(50, 20)], LINE)).toEqual([box(50, 20)]);
  });

  it("keeps a box that starts on the line whole", () => {
    expect(belowLine([box(LINE, 20)], LINE)).toEqual([box(LINE, 20)]);
  });

  it("drops a box above the line", () => {
    expect(belowLine([box(10, 20)], LINE)).toEqual([]);
  });

  it("drops a box that ends on the line", () => {
    expect(belowLine([box(20, 20)], LINE)).toEqual([]);
  });

  it("keeps the part of a box below the line", () => {
    expect(belowLine([box(30, 20)], LINE)).toEqual([box(LINE, 10)]);
  });
});

describe("fadedDisc", () => {
  it("fades evenly either side of the disc's edge", () => {
    const disc = fadedDisc(224, 28);

    expect(disc.radius).toBe(140);
    expect(disc.solidUntil).toBeCloseTo(0.6);
  });
});

describe("skyScene", () => {
  const hexes = (stops: readonly { color: string }[]) => stops.map((s) => s.color);

  it("draws the full daylight sky on a plain light phase", () => {
    const scene = skyScene(BRIGHTNESS.LIGHT, PHASE.DAY);

    expect(scene.base).toEqual({
      angle: 180,
      stops: LIGHT_SKY.base.map((s) => ({ offset: s.offset, color: s.color.hex })),
    });
    expect(scene.glow).not.toBeNull();
    expect(scene.horizon).not.toBeNull();
    expect(scene.sun).not.toBeNull();
    expect(scene.edgeWash).not.toBeNull();
    expect(scene.moon).toBeNull();
  });

  // Each tinted day phase is its own opaque sky, drawn like the plain one.
  it.each(Object.keys(LIGHT_SKY.phaseBase) as (keyof typeof LIGHT_SKY.phaseBase)[])(
    "draws the light %s sky on its own opaque base",
    (phase) => {
      const scene = skyScene(BRIGHTNESS.LIGHT, phase);

      expect(scene.base).toEqual({
        angle: 180,
        stops: LIGHT_SKY.phaseBase[phase].map((s) => ({ offset: s.offset, color: s.color.hex })),
      });
      expect(scene.base.stops.every(({ color }) => color.length === 7)).toBe(true);
      expect(scene.underlay).toBe(NEDAA_LIGHT.bg.hex);
      expect(scene.glow).toBeNull();
      expect(scene.sun).not.toBeNull();
      expect(scene.horizon).not.toBeNull();
      expect(scene.edgeWash).not.toBeNull();
    }
  );

  it.each(Object.values(BRIGHTNESS))("lights the %s Asr sky in gold", (brightness) => {
    expect(skyScene(brightness, PHASE.ASR).light).toBe(ASR_LIGHT[brightness]);
  });

  it.each([
    [BRIGHTNESS.LIGHT, PHASE.DAY],
    [BRIGHTNESS.LIGHT, PHASE.DAWN],
    [BRIGHTNESS.LIGHT, PHASE.MAGHRIB],
    [BRIGHTNESS.DARK, PHASE.NIGHT],
    [BRIGHTNESS.DARK, PHASE.DAWN],
    [BRIGHTNESS.DARK, PHASE.MAGHRIB],
  ] as const)("adds no phase light to the %s %s sky", (brightness, phase) => {
    expect(skyScene(brightness, phase).light).toBeNull();
  });

  it("draws the dark sky as its surface under the moon", () => {
    const scene = skyScene(BRIGHTNESS.DARK, PHASE.NIGHT);

    expect(hexes(scene.base.stops)).toEqual([NEDAA_DARK.surface.hex, NEDAA_DARK.surface.hex]);
    expect(scene.moon).toBe(DARK_SKY);
    expect([scene.glow, scene.horizon, scene.sun, scene.edgeWash]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  // Asr keeps the plain night surface; its gold light sits over it.
  it("draws the dark Asr sky on the plain night surface", () => {
    expect(skyScene(BRIGHTNESS.DARK, PHASE.ASR).base).toEqual(
      skyScene(BRIGHTNESS.DARK, PHASE.NIGHT).base
    );
  });

  it.each(Object.keys(NIGHT_TINTS) as (keyof typeof NIGHT_TINTS)[])(
    "tints the dark sky at %s",
    (phase) => {
      const tint = NIGHT_TINTS[phase];
      const scene = skyScene(BRIGHTNESS.DARK, phase);

      expect(scene.base.angle).toBe(tint.angle);
      expect(hexes(scene.base.stops)).toEqual([NEDAA_DARK.surface.hex, tint.to]);
    }
  );

  // A change that paints the same sky must not crossfade.
  it.each([
    ["an unknown phase", BRIGHTNESS.LIGHT, undefined, PHASE.DAY],
    ["a light night", BRIGHTNESS.LIGHT, PHASE.NIGHT, PHASE.DAY],
    ["a dark day", BRIGHTNESS.DARK, PHASE.DAY, PHASE.NIGHT],
  ] as const)("keys %s as the plain sky", (_name, brightness, phase, plain) => {
    expect(skyScene(brightness, phase).key).toBe(skyScene(brightness, plain).key);
  });

  // Night paints the plain sky in both themes, so Day stands for it.
  it("keys each painted sky apart", () => {
    const painted = Object.values(PHASE).filter((phase) => phase !== PHASE.NIGHT);
    const keys = Object.values(BRIGHTNESS).flatMap((brightness) =>
      painted.map((phase) => skyScene(brightness, phase).key)
    );

    expect(new Set(keys).size).toBe(keys.length);
  });

  // Every sky is opaque from its base up, so it sits on its palette's page colour.
  it.each(
    Object.values(BRIGHTNESS).flatMap((b) => Object.values(PHASE).map((p) => [b, p] as const))
  )("sits the %s %s sky on its palette's page colour", (brightness, phase) => {
    const palette = brightness === BRIGHTNESS.LIGHT ? NEDAA_LIGHT : NEDAA_DARK;

    expect(skyScene(brightness, phase).underlay).toBe(palette.bg.hex);
  });
});

describe("skyBackgroundImage", () => {
  const WIDTH = 430;
  const HEIGHT = 900;
  const parsed = (css: string) => processBackgroundImage(css);

  // RN's parser drops the whole list on one bad token, so every scene must parse.
  it.each([
    ["light day", BRIGHTNESS.LIGHT, PHASE.DAY, 4],
    ["light Asr", BRIGHTNESS.LIGHT, PHASE.ASR, 4],
    ["light Dawn", BRIGHTNESS.LIGHT, PHASE.DAWN, 3],
    ["dark Asr", BRIGHTNESS.DARK, PHASE.ASR, 4],
    ["dark Dawn", BRIGHTNESS.DARK, PHASE.DAWN, 3],
    ["dark night", BRIGHTNESS.DARK, PHASE.NIGHT, 3],
    ["dark Maghrib", BRIGHTNESS.DARK, PHASE.MAGHRIB, 3],
  ] as const)("paints every %s layer", (_name, brightness, phase, layers) => {
    const css = skyBackgroundImage(skyScene(brightness, phase), WIDTH, HEIGHT, false);

    expect(parsed(css)).toHaveLength(layers);
  });

  it("lists the base gradient last, so it paints at the back", () => {
    const layers = parsed(
      skyBackgroundImage(skyScene(BRIGHTNESS.LIGHT, PHASE.DAY), WIDTH, HEIGHT, false)
    );

    expect(layers.at(-1)?.type).toBe("linear-gradient");
  });

  // The wash's first stop belongs at the edge a line of text starts from.
  it.each([
    [false, 90],
    [true, 270],
  ])("turns the edge wash to the reading start (rtl: %s)", (isRTL, degrees) => {
    const [wash] = parsed(
      skyBackgroundImage(skyScene(BRIGHTNESS.LIGHT, PHASE.DAY), WIDTH, HEIGHT, isRTL)
    );

    expect(wash).toMatchObject({
      type: "linear-gradient",
      direction: { type: "angle", value: degrees },
    });
  });

  it("keeps each stop's alpha", () => {
    const [wash] = parsed(
      skyBackgroundImage(skyScene(BRIGHTNESS.LIGHT, PHASE.DAY), WIDTH, HEIGHT, false)
    );
    const alphas = wash.colorStops.map((stop: { color: number }) => (stop.color >>> 24) / 255);

    LIGHT_SKY.edgeWash.forEach(({ color }, i) =>
      expect(alphas[i]).toBeCloseTo(parseInt(color.hex.slice(7), 16) / 255, 2)
    );
  });
});

describe("arcCentre", () => {
  const W = 400;
  const H = 900;
  const PEAK = LIGHT_SKY.sun.disc.top + LIGHT_SKY.sun.disc.diameter / 2;

  it.each([
    ["rises past the start edge on the horizon", 0, SKY_ARC.start * W, SKY_ARC.horizon * H],
    ["peaks mid-sky where the prototype drew the sun", 0.5, W / 2, PEAK],
    ["sets past the end edge on the horizon", 1, SKY_ARC.end * W, SKY_ARC.horizon * H],
  ])("%s", (_name, progress, cx, cy) => {
    const got = arcCentre(progress, W, H, false);

    expect(got.cx).toBeCloseTo(cx);
    expect(got.cy).toBeCloseTo(cy);
  });

  it("rises from the right edge in a right-to-left layout", () => {
    expect(arcCentre(0.2, W, H, true).cx).toBeCloseTo(W - arcCentre(0.2, W, H, false).cx);
  });
});

describe("bodyCentre under the status bar", () => {
  const W = 400;
  const H = 900;

  it.each(INSETS)("rests a body's disc below a %s pt status bar", (clearTop) => {
    for (const body of Object.values(CELESTIAL_BODY)) {
      const disc = body === CELESTIAL_BODY.MOON ? DARK_SKY.moon.disc : LIGHT_SKY.sun.disc;
      const { cy } = bodyCentre(body, disc, W, H, false, undefined, clearTop);
      expect(cy - BODY_RADIUS[body]).toBeGreaterThanOrEqual(clearTop);
    }
  });

  it.each(INSETS)("keeps a body at the arc's peak below a %s pt status bar", (clearTop) => {
    const { cy } = bodyCentre(
      CELESTIAL_BODY.MOON,
      DARK_SKY.moon.disc,
      W,
      H,
      false,
      { body: CELESTIAL_BODY.MOON, progress: 0.5 },
      clearTop
    );
    expect(cy - BODY_RADIUS[CELESTIAL_BODY.MOON]).toBeGreaterThanOrEqual(clearTop);
  });

  it("leaves a body that is already clear where it is", () => {
    const rest = bodyCentre(CELESTIAL_BODY.MOON, DARK_SKY.moon.disc, W, H, false);
    expect(bodyCentre(CELESTIAL_BODY.MOON, DARK_SKY.moon.disc, W, H, false, undefined, 0)).toEqual(
      rest
    );
  });

  it("moves a body without a jump along its arc as the clamp starts to apply", () => {
    const steps = Array.from({ length: 401 }, (_, i) => i / 400);
    for (const body of Object.values(CELESTIAL_BODY)) {
      const disc = body === CELESTIAL_BODY.MOON ? DARK_SKY.moon.disc : LIGHT_SKY.sun.disc;
      const ys = steps.map(
        (progress) => bodyCentre(body, disc, W, H, false, { body, progress }, INSETS[3]).cy
      );
      const rawYs = steps.map(
        (progress) => bodyCentre(body, disc, W, H, false, { body, progress }).cy
      );
      const widest = Math.max(...rawYs.slice(1).map((y, i) => Math.abs(y - rawYs[i])));
      ys.slice(1).forEach((y, i) => {
        expect(Math.abs(y - ys[i])).toBeLessThanOrEqual(widest + 1e-9);
      });
    }
  });
});

describe("bodyCentre beside a window's side column", () => {
  const W = 466;
  const H = 678;
  const COLUMN = 100;
  const moonAt = (sides: { left: number; right: number }, isRTL = false, progress?: number) =>
    bodyCentre(
      CELESTIAL_BODY.MOON,
      DARK_SKY.moon.disc,
      W,
      H,
      isRTL,
      progress === undefined ? undefined : { body: CELESTIAL_BODY.MOON, progress },
      0,
      sides
    );

  it("rests the moon clear of the column", () => {
    const { cx } = moonAt({ left: 0, right: COLUMN });
    expect(cx + BODY_RADIUS[CELESTIAL_BODY.MOON]).toBeLessThanOrEqual(W - COLUMN);
  });

  it.each([false, true])(
    "stays clear of the column until it is low, then sets past the window, mirrored: %s",
    (isRTL) => {
      const radius = BODY_RADIUS[CELESTIAL_BODY.MOON];
      const steps = Array.from({ length: 101 }, (_, i) => i / 100);
      for (const sides of [
        { left: 0, right: COLUMN },
        { left: COLUMN, right: 0 },
      ]) {
        const path = steps.map((progress) => moonAt(sides, isRTL, progress));
        const over = steps.filter((_, i) => {
          const { cx } = path[i];
          return cx + radius > W - sides.right + 0.01 || cx - radius < sides.left - 0.01;
        });
        // Only the arc's low ends cross it, under the clock at its top.
        expect(over.every((progress) => progress < 0.15 || progress > 0.85)).toBe(true);
        // It rises and sets where it does with no column, and never turns back.
        for (const end of [0, 100]) {
          expect(path[end].cx).toBeCloseTo(moonAt({ left: 0, right: 0 }, isRTL, steps[end]).cx);
        }
        const way = isRTL ? -1 : 1;
        for (let i = 1; i < path.length; i += 1) {
          expect((path[i].cx - path[i - 1].cx) * way).toBeGreaterThan(0);
        }
      }
    }
  );
});

describe("sideColumns", () => {
  const phone = { width: 375, height: 812 };
  const room = (left: number, right: number, width = phone.width, x = 0) =>
    sideColumns({ left, right }, phone.width, { x, width });

  it("finds none where the window has no side inset, or an even pair", () => {
    expect(room(0, 0)).toEqual({ left: 0, right: 0 });
    // A turned phone's camera sits mid-edge, clear of both corners.
    expect(room(59, 59)).toEqual({ left: 0, right: 0 });
  });

  it("finds the one on the side that has more", () => {
    expect(room(0, 100)).toEqual({ left: 0, right: 100 });
    expect(room(100, 0)).toEqual({ left: 100, right: 0 });
  });

  it("counts only what lies over the sky", () => {
    expect(room(0, 100, 275)).toEqual({ left: 0, right: 0 });
    expect(room(0, 100, 325)).toEqual({ left: 0, right: 50 });
    expect(room(100, 0, 325, 50)).toEqual({ left: 50, right: 0 });
  });
});

describe("skyBackgroundImage with a body up", () => {
  const W = 400;
  const H = 900;
  const layersOf = (css: string) => processBackgroundImage(css);
  const lightDay = skyScene(BRIGHTNESS.LIGHT, PHASE.DAY);
  const darkNight = skyScene(BRIGHTNESS.DARK, PHASE.NIGHT);
  const sun = (progress: number) => ({ body: CELESTIAL_BODY.SUN, progress });
  const moon = (progress: number) => ({ body: CELESTIAL_BODY.MOON, progress });

  /** Light layers, front first: wash, horizon, glow, base. */
  const positionOf = (css: string, index: number) => {
    const layer = layersOf(css)[index];
    if (layer.type !== "radial-gradient") throw new Error(`layer ${index} is not radial`);
    return layer.position;
  };
  const GLOW = 2;
  const glowRest = positionOf(skyBackgroundImage(lightDay, W, H, false), GLOW);

  // The glow keeps its offset from the sun, so it moves wherever the sun goes.
  it("moves the glow along the sun's arc", () => {
    const early = skyBackgroundImage(lightDay, W, H, false, sun(0.2));
    const late = skyBackgroundImage(lightDay, W, H, false, sun(0.8));
    const moved = Number(positionOf(late, GLOW).left) - Number(positionOf(early, GLOW).left);

    expect(moved).toBeCloseTo(arcCentre(0.8, W, H, false).cx - arcCentre(0.2, W, H, false).cx);
  });

  it("rests the glow in its corner while the moon is up", () => {
    expect(positionOf(skyBackgroundImage(lightDay, W, H, false, moon(0.5)), GLOW)).toEqual(
      glowRest
    );
  });

  // Afternoon light: low on the side a line of text ends, wherever the sun is.
  describe.each(Object.values(BRIGHTNESS))("the %s Asr light", (brightness) => {
    const asr = skyScene(brightness, PHASE.ASR);
    const LIGHT = 2;
    const { cx, cy } = ASR_LIGHT[brightness];

    it.each([
      [false, cx],
      [true, 1 - cx],
    ])("sits on the reading-end side (rtl: %s)", (isRTL, across) => {
      const at = positionOf(skyBackgroundImage(asr, W, H, isRTL), LIGHT);

      expect(Number(at.left)).toBeCloseTo(across * W);
      expect(Number(at.top)).toBeCloseTo(cy * H);
    });

    it("holds still while the sun moves", () => {
      expect(positionOf(skyBackgroundImage(asr, W, H, false, sun(0.8)), LIGHT)).toEqual(
        positionOf(skyBackgroundImage(asr, W, H, false, sun(0.2)), LIGHT)
      );
    });
  });

  it("puts the moon on its arc", () => {
    const { cx } = arcCentre(0.6, W, H, false);
    // The night sky has no edge wash, so its moon discs lead the list.
    const MOON = MOON_DISCS.indexOf(CELESTIAL_BODY.MOON);

    expect(
      Number(positionOf(skyBackgroundImage(darkNight, W, H, false, moon(0.6)), MOON).left)
    ).toBeCloseTo(cx);
  });
});

describe("flattenOver", () => {
  it.each([
    ["#00000080", "#FFFFFF", "#7F7F7F"],
    ["#FF0000", "#0000FF", "#FF0000"],
    ["#FFFFFF00", "#123456", "#123456"],
  ])("lays %s over %s as %s", (top, bottom, flat) => {
    expect(flattenOver(top, bottom)).toBe(flat);
  });
});

describe("discOverlaps", () => {
  const box = { x: 100, y: 100, width: 200, height: 40 };

  it.each([
    ["inside the box", { cx: 150, cy: 120 }, true],
    ["touching an edge", { cx: 90, cy: 120 }, true],
    ["past a corner, clear of it", { cx: 90, cy: 90 }, false],
    ["above the box", { cx: 150, cy: 60 }, false],
  ])("finds a disc %s", (_name, { cx, cy }, overlaps) => {
    expect(discOverlaps(cx, cy, 12, [box])).toBe(overlaps);
  });

  it("finds nothing with no boxes", () => {
    expect(discOverlaps(150, 120, 12, [])).toBe(false);
  });
});

const MODES = Object.values(AppMode);
const SCHEMES = [NATIVE_SCHEME.LIGHT, NATIVE_SCHEME.DARK, null] as const;
const PHASES = [...Object.values(PHASE), undefined];
const EVERY_CASE = MODES.flatMap((mode) =>
  SCHEMES.flatMap((scheme) => PHASES.map((phase) => [mode, scheme, phase] as const))
);

describe("skySceneFor", () => {
  // The sky's brightness is the app's: the same rule over every input.
  it.each(EVERY_CASE)(
    "%s on a %s phone at %s paints the app's brightness",
    (mode, scheme, phase) => {
      const dark = isDarkMode(mode, scheme, phase);

      expect(skySceneFor(mode, scheme, phase).key.startsWith(dark ? "dark:" : "light:")).toBe(true);
    }
  );

  it("tints by phase under Adaptive only", () => {
    expect(skySceneFor(AppMode.ADAPTIVE, NATIVE_SCHEME.LIGHT, PHASE.ASR)).toEqual(
      skyScene(BRIGHTNESS.LIGHT, PHASE.ASR)
    );
    expect(skySceneFor(AppMode.LIGHT, NATIVE_SCHEME.LIGHT, PHASE.ASR)).toEqual(
      skyScene(BRIGHTNESS.LIGHT, undefined)
    );
    expect(skySceneFor(AppMode.SYSTEM, NATIVE_SCHEME.DARK, PHASE.MAGHRIB)).toEqual(
      skyScene(BRIGHTNESS.DARK, undefined)
    );
  });
});

describe("skySwatchFor", () => {
  const keys = (mode: AppMode) => skySwatchFor(mode).map((band) => band.scene.key);

  it("paints a fixed mode as its own plain sky", () => {
    expect(keys(AppMode.LIGHT)).toEqual([skyScene(BRIGHTNESS.LIGHT, undefined).key]);
    expect(keys(AppMode.DARK)).toEqual([skyScene(BRIGHTNESS.DARK, undefined).key]);
  });

  it("splits System into the dark and the light sky", () => {
    expect(keys(AppMode.SYSTEM)).toEqual([
      skyScene(BRIGHTNESS.DARK, undefined).key,
      skyScene(BRIGHTNESS.LIGHT, undefined).key,
    ]);
  });

  // The day's phases in order, each as Adaptive paints it, whatever the hour.
  it("bands Adaptive by every phase in the day's order", () => {
    const bands = skySwatchFor(AppMode.ADAPTIVE);

    expect(bands.map((band) => band.scene)).toEqual(
      Object.values(PHASE).map((phase) => skySceneFor(AppMode.ADAPTIVE, null, phase))
    );
    expect(bands.map((band) => band.weight)).toEqual(
      Object.values(PHASE).map((phase) => ADAPTIVE_SWATCH_WEIGHT[phase])
    );
  });

  // One sun in the day band; a disc in every narrow band would crowd it.
  it("draws Adaptive's sun on its day band alone", () => {
    const bodies = skySwatchFor(AppMode.ADAPTIVE).map((band) => band.bodies);

    expect(bodies).toEqual(Object.values(PHASE).map((phase) => phase === PHASE.DAY));
  });

  it("draws the sun or moon on every band of the other modes", () => {
    for (const mode of [AppMode.LIGHT, AppMode.DARK, AppMode.SYSTEM]) {
      expect(skySwatchFor(mode).every((band) => band.bodies)).toBe(true);
    }
  });
});

describe("sceneHorizon", () => {
  it("takes the foot of the day's base", () => {
    const scene = skyScene(BRIGHTNESS.LIGHT, PHASE.DAWN);
    expect(sceneHorizon(scene)).toBe(scene.base.stops[scene.base.stops.length - 1].color);
  });

  it("takes a phase's own light, made opaque", () => {
    const scene = skyScene(BRIGHTNESS.LIGHT, PHASE.ASR);
    const stops = scene.light!.stops;
    expect(sceneHorizon(scene)).toBe(stops[stops.length - 1].color.hex.slice(0, 7));
  });

  it("is an opaque colour on every sky", () => {
    for (const brightness of [BRIGHTNESS.LIGHT, BRIGHTNESS.DARK])
      for (const phase of [undefined, ...Object.values(PHASE)])
        expect(sceneHorizon(skyScene(brightness, phase))).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe("horizonOf", () => {
  it("reads the live scene when there is one", () => {
    const scene = skyScene(BRIGHTNESS.DARK, PHASE.ASR);
    expect(horizonOf(scene, BRIGHTNESS.LIGHT)).toBe(sceneHorizon(scene));
  });

  it("falls back to the plain sky of the brightness", () => {
    const plain = skyScene(BRIGHTNESS.DARK, undefined);
    expect(horizonOf(undefined, BRIGHTNESS.DARK)).toBe(sceneHorizon(plain));
  });
});
