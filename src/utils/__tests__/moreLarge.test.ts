import { MORE_LARGE } from "@/constants/MoreLarge";
import { bigSky, GUTTERS } from "@/utils/bigSky";
import { moreLarge } from "@/utils/moreLarge";
import { WINDOW_ROWS, WINDOWS } from "@/test-helpers/window";

const TEXT_SCALES = [0.85, 1, 1.15, 1.3, 1.6];
type Window = { width: number; height: number };
const turned = ({ width, height }: Window): Window => ({ width: height, height: width });
const room = (window: Window, textScale = 1, folded = false) => ({
  window,
  frame: window.width,
  textScale,
  folded,
});

describe("moreLarge", () => {
  it.each(WINDOW_ROWS)("takes the same windows as Today: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const given = room(window, textScale);
      expect(moreLarge(given) === null).toBe(bigSky(given) === null);
    }
  });

  it("keeps the two panes on a bent fold", () => {
    expect(moreLarge(room(turned(WINDOWS.duoInner), 1, true))).toBeNull();
  });

  it("sets the tiles two by two upright and in one row turned", () => {
    for (const window of [WINDOWS.ipad13, WINDOWS.ipad11, WINDOWS.duoInner, WINDOWS.pixelFold]) {
      expect(moreLarge(room(window))?.columns).toBe(2);
      expect(moreLarge(room(turned(window)))?.columns).toBe(4);
    }
  });

  it.each(WINDOW_ROWS)("gives every tile room for its words: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const large = moreLarge(room(window, textScale));
      if (!large) continue;
      const { columns, column } = large;
      const tile = (column - GUTTERS - MORE_LARGE.gap.points * (columns - 1)) / columns;
      expect(tile).toBeGreaterThanOrEqual(MORE_LARGE.tile.words * large.text - 0.01);
      expect(large.column).toBeLessThanOrEqual(window.width);
      expect(large.text).toBeGreaterThanOrEqual(textScale);
      expect(large.text).toBeLessThanOrEqual(textScale * MORE_LARGE.scale);
    }
  });

  it("draws larger on a tablet than on the open Duo", () => {
    const tablet = moreLarge(room(turned(WINDOWS.ipad13)));
    const duo = moreLarge(room(turned(WINDOWS.duoInner)));
    expect(tablet?.text).toBeGreaterThan(duo?.text ?? Infinity);
    expect(tablet?.tile).toBeGreaterThan(duo?.tile ?? Infinity);
  });
});
