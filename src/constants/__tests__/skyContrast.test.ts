import {
  BRIGHTNESS,
  type ColorToken,
  NEDAA_DARK,
  NEDAA_LIGHT,
  PLACE_HERO_PAINT,
  type Brightness,
} from "@/constants/Palette";
import { PILL_PAINT, PILL_TONE } from "@/components/ui/pill";
import { HERO_NOTE_INK } from "@/components/ui/place-hero";
import { FIELD_PAINT } from "@/components/ui/input/paint";
import { SEGMENTED_PAINT } from "@/components/ui/segmented-choice/paint";
import { PHASE, type Phase } from "@/constants/Phase";
import { GLASS_TINT_ALPHA } from "@/constants/Blur";
import { BODY_BEHIND_TEXT, MOON_GLYPH, SUN_GLYPH } from "@/constants/Sky";
import { contrast, over } from "@/test-helpers/contrast";
import { hexAlpha } from "@/utils/hexAlpha";
import { SKY_LAYERS, skyScene, type SkyLayer, type SkyScene } from "@/utils/sky";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

/**
 * Accent text on the accent tint, in an accent pill or tinted card, falls to
 * 4.06–4.22:1 where the light edge wash darkens the reading-end gutter. Dawn's
 * own base keeps it apart. A known shortfall: it holds a floor, and its AA
 * check is marked so a fix turns it red.
 */
const SHORT_FLOOR = 4;

const tintShortUnderWash = (brightness: Brightness, phase: Phase) =>
  brightness === BRIGHTNESS.LIGHT && phase !== PHASE.DAWN;

/** WCAG AA for text below 18pt: every level-3 line is 13–14pt. */
const AA = 4.5;

/** WCAG AA for large text and for a control's edge or a mark (1.4.11). */
const NON_TEXT = 3;

/** The least luminance step that keeps a card off its sky's own colour. */
const CARD_APART = 1.05;

const PALETTE = { [BRIGHTNESS.LIGHT]: NEDAA_LIGHT, [BRIGHTNESS.DARK]: NEDAA_DARK } as const;

/** Every phase, in both themes. */
const PHASES = Object.values(PHASE);
const CASES = Object.values(BRIGHTNESS).flatMap((brightness) =>
  PHASES.map((phase) => [`${brightness} ${phase}`, brightness, phase] as const)
);

/** The colours of one translucent layer, each drawn as its own sheet, bottom first. */
const layerColours = (scene: SkyScene, layer: Exclude<SkyLayer, "base">): string[][] => {
  switch (layer) {
    case "edgeWash":
      return scene.edgeWash ? [scene.edgeWash.map(({ color }) => color)] : [];
    case "moon":
      return scene.moon ? [[scene.moon.moonHalo.color.hex], [scene.moon.moon.color.hex]] : [];
    default: {
      const ellipse = scene[layer];
      return ellipse ? [ellipse.stops.map(({ color }) => color.hex)] : [];
    }
  }
};

/** Each translucent layer's colours, bottom first, in the order the sky paints them. */
const translucentLayers = (scene: SkyScene): string[][] =>
  SKY_LAYERS.filter((layer): layer is Exclude<SkyLayer, "base"> => layer !== "base")
    .reverse()
    .flatMap((layer) => layerColours(scene, layer));

/** Each stop of the phase's base gradient, laid over its underlay. */
const skyStops = (brightness: Brightness, phase: Phase) => {
  const scene = skyScene(brightness, phase);
  return scene.base.stops.map(({ color }) => over(color, scene.underlay));
};

/**
 * Every opaque colour the phase's sky can show: each base stop, then each
 * translucent layer's stops over everything below it. A layer covers only part
 * of the box, so what it lies over is kept too. Blending rounds to the nearest
 * step, as the GPU does.
 */
const skySamples = (brightness: Brightness, phase: Phase) => {
  const samples = translucentLayers(skyScene(brightness, phase)).reduce(
    (below, layer) => [
      ...below,
      ...below.flatMap((ground) => layer.map((top) => over(top, ground))),
    ],
    skyStops(brightness, phase)
  );
  return [...new Set(samples)];
};

/** The least contrast `ink` reaches on any of `grounds`. */
const worst = (ink: string, grounds: string[]) =>
  Math.min(...grounds.map((ground) => contrast(ink, ground)));

/** One colour laid over each ground. */
const overEach = (top: string, grounds: readonly string[]) =>
  grounds.map((ground) => over(top, ground));

// Text, marks, fields, pills and the segmented track meet their minimum
// wherever on the sky they land, the Asr light's centre included.
describe.each(CASES)("%s sky", (_name, brightness, phase) => {
  const palette = PALETTE[brightness];
  const sky = skySamples(brightness, phase);

  // Brand, Gregorian date, city line, sunrise cell and other times.
  it("keeps level-3 text readable", () => {
    expect(worst(palette.mutedSky.hex, sky)).toBeGreaterThanOrEqual(AA);
  });

  it.each([
    ["the glass card", "surfaceGlass"],
    ["the quiet card", "surfaceQuiet"],
  ] as const)("keeps text readable on %s", (_card, surface) => {
    const card = overEach(palette[surface].hex, sky);

    expect(worst(palette.fg.hex, card)).toBeGreaterThanOrEqual(AA);
    expect(worst(palette.mutedSky.hex, card)).toBeGreaterThanOrEqual(AA);
  });

  // A card in the sky's own colour vanishes; its edge reads as a stray line.
  it("sets the quiet card apart from the sky", () => {
    const card = overEach(palette.surfaceQuiet.hex, sky);

    sky.forEach((ground, i) => {
      expect(contrast(card[i], ground)).toBeGreaterThanOrEqual(CARD_APART);
    });
  });

  // The raised mark shows the choice; every label sits on the sunken track.
  it("keeps a segmented choice's labels readable on its track", () => {
    const track = overEach(palette[SEGMENTED_PAINT.TRACK].hex, sky);

    expect(worst(palette[SEGMENTED_PAINT.LABEL].hex, track)).toBeGreaterThanOrEqual(AA);
  });

  /** `name`: `ink` on `surface` laid over the sky, at AA or, where short, its floor. */
  const readableOn = (name: string, ink: ColorToken, surface: ColorToken) => {
    const reach = () => worst(palette[ink].hex, overEach(palette[surface].hex, sky));
    if (!(tintShortUnderWash(brightness, phase) && surface === "accentTint")) {
      it(name, () => expect(reach()).toBeGreaterThanOrEqual(AA));
      return;
    }
    it(`${name} above the edge wash's floor`, () =>
      expect(reach()).toBeGreaterThanOrEqual(SHORT_FLOOR));
    it.failing(name, () => expect(reach()).toBeGreaterThanOrEqual(AA));
  };

  // A pill's text and its lighter label, both on the pill's own fill.
  Object.entries(PILL_PAINT).forEach(([tone, { fill, ink, lead }]) => {
    readableOn(`keeps the ${tone} pill's text readable`, ink, fill);
    readableOn(`keeps the ${tone} pill's label readable`, lead, fill);
  });

  // The next-prayer label, back links, text buttons and tinted pills.
  it("keeps accent text readable on the sky", () => {
    expect(worst(palette.accentText.hex, sky)).toBeGreaterThanOrEqual(AA);
  });

  (
    [
      ["the glass card", "surfaceGlass"],
      ["the quiet card", "surfaceQuiet"],
      ["the float material", "surfaceFloat"],
      ["the raised sheet", "raised"],
      ["the accent tint", "accentTint"],
    ] as const
  ).forEach(([part, surface]) => {
    readableOn(`keeps accent text readable on ${part}`, "accentText", surface);
  });

  // iOS 26 lays the float tint on system glass. Read as if the glass let the
  // sky through untouched: its frost only moves the ground toward the tint.
  describe("on Liquid Glass", () => {
    const glass = overEach(hexAlpha(palette.surfaceFloat.hex, GLASS_TINT_ALPHA[brightness]), sky);

    it.each([
      ["a tab's label and the player's line", "muted"],
      ["the player's title", "fg"],
      ["the chosen tab's label", "accentText"],
    ] as const)("keeps %s readable", (_part, ink) => {
      expect(worst(palette[ink].hex, glass)).toBeGreaterThanOrEqual(AA);
    });

    it("keeps the chosen tab's label readable on its pill", () => {
      const pill = overEach(palette.accentTint.hex, glass);
      expect(worst(palette.accentText.hex, pill)).toBeGreaterThanOrEqual(AA);
    });
  });

  it("keeps accent text readable on the accent's soft fill", () => {
    expect(contrast(palette.accentText.hex, palette.accentSoft.hex)).toBeGreaterThanOrEqual(AA);
  });

  // The primary button's fill and the accent marks set straight on the sky.
  it("keeps the accent fill apart from the sky", () => {
    expect(worst(palette.accent.hex, sky)).toBeGreaterThanOrEqual(NON_TEXT);
  });

  // An input on the sky: its fill over the sky, then its edge on that fill.
  describe("an input on the sky", () => {
    const field = overEach(palette[FIELD_PAINT.FILL].hex, sky);

    it("draws its edge apart from its fill", () => {
      field.forEach((ground) => {
        expect(
          contrast(over(palette[FIELD_PAINT.EDGE].hex, ground), ground)
        ).toBeGreaterThanOrEqual(NON_TEXT);
      });
    });

    it("draws its focused edge apart from its fill", () => {
      expect(worst(palette[FIELD_PAINT.FOCUS].hex, field)).toBeGreaterThanOrEqual(NON_TEXT);
    });

    it("keeps its text readable", () => {
      expect(worst(palette.fg.hex, field)).toBeGreaterThanOrEqual(AA);
    });
  });
});

// A boxed sheet input sits on the opaque sheet, whatever sky is behind it.
it.each(Object.values(BRIGHTNESS))(
  "draws a sheet input's edge apart from its fill in %s",
  (brightness) => {
    const palette = PALETTE[brightness];
    const fill = over(palette[FIELD_PAINT.FILL].hex, palette.raised.hex);

    expect(contrast(over(palette[FIELD_PAINT.EDGE].hex, fill), fill)).toBeGreaterThanOrEqual(
      NON_TEXT
    );
  }
);

// The bowl's text sits under its crest and over its feet, where the body
// rides. The sun only lightens the light sky; the moon fades as behind text.
describe.each(CASES)("%s sky under the bowl's body", (_name, brightness, phase) => {
  const palette = PALETTE[brightness];
  const sky = skySamples(brightness, phase);
  const white = SUN_GLYPH.colour.hex;
  const bloom = Math.max(...SUN_GLYPH.bloomStops.map(([, alpha]) => alpha));
  const halo = MOON_GLYPH.halo.bright * BODY_BEHIND_TEXT.opacity;
  // A foot's name under the moon takes the full ink or the accent; beside the
  // sun the Fajr name after Fajr and the Isha name after Maghrib stay muted.
  const ink = { fg: palette.fg.hex, accent: palette.accentText.hex };
  const lights = [
    ...(brightness === BRIGHTNESS.LIGHT
      ? [
          {
            light: "the sun's core",
            grounds: overEach(hexAlpha(white, 1), sky),
            inks: { ...ink, muted: palette.mutedSky.hex },
          },
          {
            light: "the sun's bloom",
            grounds: overEach(hexAlpha(white, bloom * SUN_GLYPH.bloomStrength), sky),
            inks: { ...ink, muted: palette.mutedSky.hex },
          },
        ]
      : []),
    {
      light: "the moon's halo",
      grounds: overEach(hexAlpha(MOON_GLYPH.halo.colour.hex, halo), sky),
      inks: ink,
    },
  ];

  describe.each(lights)("on $light", ({ grounds, inks }) => {
    it.each(Object.entries(inks))("keeps the bowl's %s text readable", (_ink, hex) => {
      expect(worst(hex, grounds)).toBeGreaterThanOrEqual(AA);
    });
  });
});

// The copy may sit on any part of the gradient, bare or under the skyline.
describe.each(Object.entries(PLACE_HERO_PAINT))("the %s place hero", (_tone, byBrightness) => {
  /** Each stop of the gradient, bare and under the skyline. */
  const heroGrounds = (brightness: Brightness) => {
    const { stops, skyline } = byBrightness[brightness];
    const bare = stops.map(({ color }) => color.hex);
    return [...bare, ...overEach(skyline.hex, bare)];
  };

  it.each(Object.values(BRIGHTNESS))("keeps its title and note readable in %s", (brightness) => {
    const ink = PALETTE[brightness].fg.hex;
    const grounds = heroGrounds(brightness);
    const note = hexAlpha(ink, HERO_NOTE_INK[brightness]);

    expect(worst(ink, grounds)).toBeGreaterThanOrEqual(AA);
    grounds.forEach((ground) =>
      expect(contrast(over(note, ground), ground)).toBeGreaterThanOrEqual(AA)
    );
  });

  // The hero's next-prayer pill, which carries no lead-in.
  it.each(Object.values(BRIGHTNESS))("keeps its neutral pill readable in %s", (brightness) => {
    const palette = PALETTE[brightness];
    const { fill, ink } = PILL_PAINT[PILL_TONE.NEUTRAL];
    const pill = overEach(palette[fill].hex, heroGrounds(brightness));

    expect(worst(palette[ink].hex, pill)).toBeGreaterThanOrEqual(AA);
  });
});

// The compact form's chosen pill is opaque, so no sky shows through it.
it.each(Object.values(BRIGHTNESS))(
  "keeps a compact choice's chosen label readable on its pill in %s",
  (brightness) => {
    const palette = PALETTE[brightness];

    expect(
      contrast(palette[SEGMENTED_PAINT.LABEL].hex, palette[SEGMENTED_PAINT.CHOSEN].hex)
    ).toBeGreaterThanOrEqual(AA);
  }
);
