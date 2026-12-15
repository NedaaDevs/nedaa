import { HIGHLIGHT_COLORS, QURAN_THEME_COLORS } from "@/constants/Quran";
import { toEngineColour } from "@/utils/engineColour";

describe("toEngineColour", () => {
  it.each([
    ["rgba(170, 130, 50, 0.18)", "#aa82322e"],
    ["rgba(46,154,160,0.20)", "#2e9aa033"],
    ["rgb(28, 93, 125)", "#1c5d7dff"],
    ["rgba(0,0,0,0)", "#00000000"],
    ["rgba(255,255,255,1)", "#ffffffff"],
    ["rgba(170, 130, 50, 18%)", "#aa82322e"],
    ["rgb(12.4, 99.6, 255)", "#0c64ffff"],
  ])("writes %s as %s", (css, hex) => {
    expect(toEngineColour(css)).toBe(hex);
  });

  // Each bridge reads a short hex its own way, so every hex leaves as
  // #rrggbbaa.
  it.each([
    ["#d6a3264d", "#d6a3264d"],
    ["#D6A326", "#d6a326ff"],
    ["#FFF", "#ffffffff"],
    ["#f80c", "#ff8800cc"],
  ])("writes hex %s as %s", (css, hex) => {
    expect(toEngineColour(css)).toBe(hex);
  });

  it("leaves a colour it cannot read for the engine's default", () => {
    expect(toEngineColour("gold")).toBe("gold");
    expect(toEngineColour("#ff00f")).toBe("#ff00f");
  });

  // The engine reads hex only; anything else draws its default gold band.
  it("gives the engine hex for every wash and tint the reader uses", () => {
    const washes = Object.values(QURAN_THEME_COLORS).map((c) => c.highlightColor);
    const tints = Object.values(HIGHLIGHT_COLORS).flatMap((c) => [c.tintLight, c.tintDark]);
    for (const css of [...washes, ...tints]) {
      expect(toEngineColour(css)).toMatch(/^#[0-9a-f]{8}$/);
    }
  });
});
