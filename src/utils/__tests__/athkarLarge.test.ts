import { ATHKAR_LARGE, ATHKAR_TIER } from "@/constants/AthkarLarge";
import { WINDOW_ROWS, WINDOWS } from "@/test-helpers/window";
import { athkarLarge } from "@/utils/athkarLarge";
import { bigSky } from "@/utils/bigSky";

const TEXT_SCALES = [0.85, 1, 1.15, 1.3, 1.6];
type Window = { width: number; height: number };
const turned = ({ width, height }: Window): Window => ({ width: height, height: width });
const room = (window: Window, { textScale = 1, folded = false, inset = 0 } = {}) => ({
  window,
  frame: window.width - inset,
  textScale,
  folded,
});

describe("athkarLarge", () => {
  it.each(WINDOW_ROWS)("takes the same windows as Today: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const given = room(window, { textScale });
      expect(athkarLarge(given) === null).toBe(bigSky(given) === null);
    }
  });

  it("keeps the phone's layout on a bent fold", () => {
    expect(athkarLarge(room(WINDOWS.duoInner, { folded: true }))).toBeNull();
  });

  it("sets the count beside the dhikr on a window wider than it is tall", () => {
    for (const window of [WINDOWS.duoInner, WINDOWS.ipad11, WINDOWS.ipad13]) {
      expect(athkarLarge(room(window))?.beside).toBe(false);
      expect(athkarLarge(room(turned(window)))?.beside).toBe(true);
    }
  });

  it("draws the largest words on an iPad, a step less on an open fold", () => {
    expect(athkarLarge(room(WINDOWS.ipad13))?.tier).toBe(ATHKAR_TIER.BIG);
    expect(athkarLarge(room(turned(WINDOWS.ipad13)))?.tier).toBe(ATHKAR_TIER.BIG);
    expect(athkarLarge(room(WINDOWS.duoInner))?.tier).toBe(ATHKAR_TIER.MID);
    expect(athkarLarge(room(turned(WINDOWS.duoInner)))?.tier).toBe(ATHKAR_TIER.MID);
  });

  it.each(WINDOW_ROWS)("keeps both parts in the frame: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      for (const inset of [0, 64]) {
        const given = room(window, { textScale, inset });
        const large = athkarLarge(given);
        if (!large) continue;
        expect(large.column).toBeLessThanOrEqual(given.frame);
        expect(large.ring).toBeGreaterThanOrEqual(ATHKAR_LARGE.ring.least);
        expect(large.ring).toBeLessThanOrEqual(ATHKAR_LARGE.ring.most);
        expect(large.ring).toBeLessThanOrEqual(large.foot);
        // Side by side the two share the column; one over the other, the text pages edge to edge.
        if (large.beside) expect(large.pager + large.foot).toBe(large.column);
        else expect(large.pager).toBe(given.frame);
      }
    }
  });
});
