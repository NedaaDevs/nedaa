import { QIBLA_LARGE } from "@/constants/QiblaLarge";
import { WINDOW_ROWS, WINDOWS, type WindowSize } from "@/test-helpers/window";
import { bigSky, GUTTERS } from "@/utils/bigSky";
import { QIBLA_DIAL_MAX_SIZE } from "@/utils/qiblaDialGeometry";
import { qiblaLarge } from "@/utils/qiblaLarge";

const TEXT_SCALES = [0.85, 1, 1.15, 1.3, 1.6];
const turned = ({ width, height }: WindowSize): WindowSize => ({ width: height, height: width });
const room = (window: WindowSize, { textScale = 1, folded = false, inset = 0 } = {}) => ({
  window,
  frame: window.width - inset,
  textScale,
  folded,
});

describe("qiblaLarge", () => {
  it.each(WINDOW_ROWS)("takes the same windows as Today: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const given = room(window, { textScale });
      expect(qiblaLarge(given) === null).toBe(bigSky(given) === null);
    }
  });

  it("keeps the phone's layout on a bent fold", () => {
    expect(qiblaLarge(room(WINDOWS.duoInner, { folded: true }))).toBeNull();
  });

  it("sets the words beside the dial on a window wider than it is tall", () => {
    for (const window of [WINDOWS.duoInner, WINDOWS.ipad11, WINDOWS.ipad13]) {
      expect(qiblaLarge(room(window))?.beside).toBe(false);
      expect(qiblaLarge(room(turned(window)))?.beside).toBe(true);
    }
  });

  it("draws a larger dial than a phone's on an iPad and an open Duo", () => {
    for (const window of [WINDOWS.duoInner, WINDOWS.ipad11, WINDOWS.ipad13]) {
      for (const shape of [window, turned(window)]) {
        // Side tabs take their width on a turned window.
        const inset = shape.width > shape.height ? 64 : 0;
        expect(qiblaLarge(room(shape, { inset }))?.dial).toBeGreaterThan(
          QIBLA_DIAL_MAX_SIZE.EXPANDED
        );
      }
    }
  });

  it("writes the largest words on an iPad, a step less on an open fold", () => {
    expect(qiblaLarge(room(WINDOWS.ipad13))?.roomy).toBe(true);
    expect(qiblaLarge(room(turned(WINDOWS.ipad11)))?.roomy).toBe(true);
    expect(qiblaLarge(room(WINDOWS.duoInner))?.roomy).toBe(false);
    expect(qiblaLarge(room(turned(WINDOWS.duoInner)))?.roomy).toBe(false);
  });

  it("gives larger text its room from the dial", () => {
    const at = (window: WindowSize, textScale: number) =>
      qiblaLarge(room(window, { textScale }))?.dial ?? Number.NaN;
    expect(at(WINDOWS.ipad11, 1.3)).toBeLessThan(at(WINDOWS.ipad11, 1));
    expect(at(WINDOWS.duoInner, 0.85)).toBe(at(WINDOWS.duoInner, 1));
  });

  it("writes a hint large only where the dial outgrew the text", () => {
    const hint = (window: WindowSize, textScale: number) =>
      qiblaLarge(room(window, { textScale }))?.largeHint;
    for (const window of [WINDOWS.duoInner, WINDOWS.ipad11, WINDOWS.ipad13]) {
      for (const shape of [window, turned(window)]) expect(hint(shape, 1)).toBe(true);
    }
    // The dial is down to a phone's size, or near it, under larger text.
    const tablet = { width: 1280, height: 720 };
    expect(hint(tablet, 1)).toBe(true);
    expect(hint(tablet, 1.3)).toBe(false);
    expect(hint(tablet, 1.5)).toBe(false);
  });

  it.each(WINDOW_ROWS)("keeps the dial and words in the frame: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      for (const inset of [0, 64, 168]) {
        const given = room(window, { textScale, inset });
        const large = qiblaLarge(given);
        if (!large) continue;
        const inner = given.frame - GUTTERS;
        if (large.beside) {
          // The words keep at least the dial's half.
          expect(large.dial * 2 + GUTTERS).toBeLessThanOrEqual(inner);
          expect(large.dial).toBeLessThanOrEqual(QIBLA_LARGE.dial.beside);
        } else {
          expect(large.dial).toBeLessThanOrEqual(inner);
          expect(large.dial).toBeLessThanOrEqual(QIBLA_LARGE.dial.stacked);
          expect(large.dial).toBeGreaterThanOrEqual(QIBLA_DIAL_MAX_SIZE.EXPANDED);
        }
      }
    }
  });
});
