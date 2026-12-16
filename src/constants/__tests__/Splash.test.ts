import { readFileSync } from "fs";
import { join } from "path";

import { BRAND_MARK } from "@/constants/BrandMark";
import { BRIGHTNESS } from "@/constants/Palette";
import { SPLASH_EXIT, SPLASH_GROUND, SPLASH_LOGO_SIZE, SPLASH_REVEAL } from "@/constants/Splash";

const ROOT = join(__dirname, "../../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

type PluginEntry = string | [string, Record<string, unknown>];
const plugins: PluginEntry[] = JSON.parse(read("app.json")).expo.plugins;
const still = plugins.find((entry) => entry[0] === "expo-splash-screen")?.[1];

// The cover must repeat the native still frame, or the handover jumps.
describe("the splash the app draws", () => {
  it("has the still splash's grounds and logo size", () => {
    expect(still).toMatchObject({
      backgroundColor: SPLASH_GROUND[BRIGHTNESS.LIGHT],
      dark: { backgroundColor: SPLASH_GROUND[BRIGHTNESS.DARK] },
      imageWidth: SPLASH_LOGO_SIZE,
    });
  });

  it("draws the app icon's own mark", () => {
    const { path, offset, scale } = BRAND_MARK;
    const svg = read("assets/images/Nedaa.icon/Assets/mark.svg");

    expect(svg).toContain(`d="${path}"`);
    expect(svg).toContain(`translate(${offset.x},${offset.y}) scale(${scale})`);
  });

  it("fades a start without the motion in 300 ms", () => {
    expect(SPLASH_EXIT.FADE).toEqual({ duration: 300, fade: true });
  });

  it("gives the motion 600 ms, the logo gone before the ground", () => {
    expect(SPLASH_REVEAL.RISE_MS).toBe(600);
    expect(SPLASH_REVEAL.DISSOLVE_MS).toBeLessThan(SPLASH_REVEAL.RISE_MS);
  });
});
