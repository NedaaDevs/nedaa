import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { UMRAH_LARGE } from "@/constants/UmrahLarge";
import { bigSky } from "@/utils/bigSky";
import { isSquat, umrahLarge } from "@/utils/umrahLarge";
import { PHONE, WINDOW_ROWS, WINDOWS } from "@/test-helpers/window";

const TEXT_SCALES = [0.85, 1, 1.15, 1.3, 1.6];
type Window = { width: number; height: number };
const turned = ({ width, height }: Window): Window => ({ width: height, height: width });
const room = (window: Window, textScale = 1, folded = false) => ({
  window,
  frame: window.width,
  textScale,
  folded,
});

describe("umrahLarge", () => {
  it.each(WINDOW_ROWS)("takes the same windows as Today: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const given = room(window, textScale);
      expect(umrahLarge(given) === null).toBe(bigSky(given) === null);
    }
  });

  it("keeps the two panes on a bent fold", () => {
    expect(umrahLarge(room(WINDOWS.duoInner, 1, true))).toBeNull();
  });

  it("sets the words beside the drawing on a window wider than it is tall", () => {
    expect(umrahLarge(room(turned(WINDOWS.duoInner)))?.beside).toBe(true);
    expect(umrahLarge(room(WINDOWS.duoInner))?.beside).toBe(false);
    expect(umrahLarge(room(WINDOWS.ipad13))?.beside).toBe(false);
  });

  it("gives an iPad the widest ring", () => {
    expect(umrahLarge(room(WINDOWS.ipad13))?.ring).toBe(UMRAH_LARGE.ring.most);
    expect(umrahLarge(room(WINDOWS.ipad11))?.ring).toBe(UMRAH_LARGE.ring.most);
  });

  it("leaves the intro's longer words their room under an upright ring", () => {
    const upright = room(WINDOWS.duoInner);
    const ring = umrahLarge(upright)?.ring ?? 0;
    expect(umrahLarge(upright, true)?.ring).toBe(ring - UMRAH_LARGE.rest.intro);
    const wide = room(turned(WINDOWS.duoInner));
    expect(umrahLarge(wide, true)).toEqual(umrahLarge(wide));
  });

  it.each(WINDOW_ROWS)("keeps the drawing in its column: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const large = umrahLarge(room(window, textScale));
      if (!large) continue;
      expect(large.ring).toBeGreaterThanOrEqual(UMRAH_LARGE.ring.least * Math.max(1, textScale));
      expect(large.ring).toBeLessThanOrEqual(large.drawing);
      expect(large.column).toBeLessThanOrEqual(window.width);
      const across = large.beside ? 2 * large.drawing + UMRAH_LARGE.gap : large.drawing;
      expect(across).toBeLessThanOrEqual(large.column);
    }
  });
});

describe("isSquat", () => {
  it.each([WINDOWS.duoOuter, WINDOWS.duoInnerHalf])(
    "takes a small upright window without a phone's height: $width x $height",
    (window) => expect(isSquat(window)).toBe(true)
  );

  it.each([
    PHONE,
    { width: 375, height: 667 },
    { width: 320, height: 568 },
    { width: 360, height: 640 },
    { width: 440, height: 956 },
  ])("leaves a phone as it is, upright and turned: $width x $height", (phone) => {
    expect(isSquat(phone)).toBe(false);
    expect(isSquat(turned(phone))).toBe(false);
  });

  it.each(WINDOW_ROWS)("leaves a large window alone: $name $orientation", (window) => {
    if (resolveDeviceClass(window) !== DEVICE_CLASS.EXPANDED) return;
    expect(isSquat(window)).toBe(false);
  });

  it("leaves a turned window to its two panes", () => {
    expect(isSquat(turned(WINDOWS.duoOuter))).toBe(false);
  });
});
