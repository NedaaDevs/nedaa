import { processColor } from "react-native";
import processBackgroundImage from "react-native/Libraries/StyleSheet/processBackgroundImage";

import { RINGING_GROUND_SHAPE } from "@/constants/AlarmRinging";
import { BRIGHTNESS, NEDAA_DARK, NEDAA_LIGHT, RINGING_GROUND } from "@/constants/Palette";
import { contrast, TEXT_AA } from "@/test-helpers/contrast";
import { ringingGroundImage } from "@/utils/ringingGround";

const PHONE = { width: 390, height: 844 };
const { WASH_DEPTH } = RINGING_GROUND_SHAPE;
/** The shortest status bar any supported iPhone reserves, in points. */
const SMALLEST_TOP_INSET = 20;

/** `over` drawn on `under` at `over`'s alpha, as an opaque `#RRGGBB`. */
const blend = (over: string, under: string, alpha: number) => {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const mixed = [1, 3, 5].map((i) =>
    Math.round(channel(over, i) * alpha + channel(under, i) * (1 - alpha))
  );
  return `#${mixed
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
};

const alphaOf = (hex: string) => parseInt(hex.slice(7, 9), 16) / 255;

describe("ringingGroundImage", () => {
  it("washes the day from the glow at the top to clear at the wash's depth", () => {
    const { glow, clear } = RINGING_GROUND[BRIGHTNESS.LIGHT];
    const [image] = processBackgroundImage(ringingGroundImage(BRIGHTNESS.LIGHT, PHONE));
    const stops = image?.colorStops ?? [];
    expect(stops[0]).toEqual({ color: processColor(glow.hex), position: 0 });
    expect(stops.at(-1)).toEqual({ color: processColor(clear.hex), position: WASH_DEPTH });
  });

  it.each([PHONE, { width: 320, height: 568 }, { width: 1024, height: 1366 }])(
    "lights the night from the glow to clear, reaching into a $width x $height screen",
    (size) => {
      const { glow, clear } = RINGING_GROUND[BRIGHTNESS.DARK];
      const [image] = processBackgroundImage(ringingGroundImage(BRIGHTNESS.DARK, size));
      if (image?.type !== "radial-gradient") throw new Error("expected a radial gradient");
      const stops = image.colorStops;
      expect(stops[0]?.color).toBe(processColor(glow.hex));
      expect(stops.at(-1)?.color).toBe(processColor(clear.hex));
      // The glow's clear edge lies past the screen's top and left edges.
      const reach = parseFloat(String(stops.at(-1)?.position)) / 100;
      // RN's types leave out the parsed ellipse size.
      const { size: radius, position: centre } = image as typeof image & {
        size: { x: number; y: number };
      };
      expect(Number(centre.left) + Number(radius.x) * reach).toBeGreaterThan(0);
      expect(Number(centre.top) + Number(radius.y) * reach).toBeGreaterThan(0);
    }
  );

  // RN's parser drops the whole image on one bad token.
  it.each([
    [BRIGHTNESS.LIGHT, "linear-gradient"],
    [BRIGHTNESS.DARK, "radial-gradient"],
  ] as const)("%s parses as one %s", (brightness, type) => {
    const parsed = processBackgroundImage(ringingGroundImage(brightness, PHONE));
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.type).toBe(type);
  });

  it.each([
    { width: 320, height: 568 },
    { width: 1024, height: 1366 },
  ])("parses at $width x $height", (size) => {
    for (const brightness of Object.values(BRIGHTNESS)) {
      expect(processBackgroundImage(ringingGroundImage(brightness, size))).toHaveLength(1);
    }
  });
});

describe("ringing ground contrast", () => {
  const INKS = {
    [BRIGHTNESS.LIGHT]: [NEDAA_LIGHT.fg.hex, NEDAA_LIGHT.muted.hex],
    [BRIGHTNESS.DARK]: [NEDAA_DARK.fg.hex, NEDAA_DARK.muted.hex],
  };

  it.each(Object.values(BRIGHTNESS))("%s text reads on the base", (brightness) => {
    for (const ink of INKS[brightness]) {
      expect(contrast(ink, RINGING_GROUND[brightness].base.hex)).toBeGreaterThanOrEqual(TEXT_AA);
    }
  });

  // Text starts below the status bar; the day wash is deepest behind it.
  it.each(Object.values(BRIGHTNESS))("%s text reads on the glow below the bar", (brightness) => {
    const { base, glow } = RINGING_GROUND[brightness];
    const fade = brightness === BRIGHTNESS.LIGHT ? 1 - SMALLEST_TOP_INSET / WASH_DEPTH : 1;
    const deepest = blend(glow.hex, base.hex, alphaOf(glow.hex) * fade);
    for (const ink of INKS[brightness]) {
      expect(contrast(ink, deepest)).toBeGreaterThanOrEqual(TEXT_AA);
    }
  });
});
