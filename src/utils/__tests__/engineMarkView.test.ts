import { ENGINE_PAGE_UNITS } from "@/constants/QuranEngine";
import { MARK_BOX_PAD, markBoxTop, markInView } from "@/utils/engineMarkView";
import { isZoomedIn } from "@/utils/engineZoom";

const mark = {
  decoration: 0,
  surah: 2,
  ayah: 5,
  line: 3,
  cx: 100,
  cy: 200,
  r: 20,
  ornamentPath: 0,
  numeralPath: 1,
};

describe("markInView", () => {
  // [platform, density, fitScale, fitX, fitY] -> [cx, cy, r]
  it.each([
    ["iOS, no fit", 1, 1, 0, 0, [100, 200, 20]],
    ["iOS, fit with an offset", 1, 0.9, 12, 4, [102, 184, 18]],
    ["Android mdpi", 1, 1, 0, 0, [100, 200, 20]],
    ["Android xhdpi", 2, 1, 0, 0, [50, 100, 10]],
    ["Android 2.625", 2.625, 1, 0, 0, [38.095, 76.19, 7.619]],
    ["Android xxhdpi, fit with an offset", 3, 0.9, 30, 12, [40, 64, 6]],
  ])("places a mark on %s", (_name, density, fitScale, fitX, fitY, [cx, cy, r]) => {
    const at = markInView(mark, { fitScale, fitX, fitY }, density);
    expect(at.cx).toBeCloseTo(cx, 3);
    expect(at.cy).toBeCloseTo(cy, 3);
    expect(at.r).toBeCloseTo(r, 3);
    expect(at).toMatchObject({ surah: 2, ayah: 5, line: 3 });
  });
});

describe("markBoxTop", () => {
  it.each([357, 834])(
    "stands the medallion's box the pad over its ink, scaled to a %d-wide view",
    (viewWidth) => {
      const inkTop = mark.cy - mark.r;
      const scale = viewWidth / ENGINE_PAGE_UNITS;
      expect(inkTop - markBoxTop(mark, viewWidth)).toBeCloseTo(MARK_BOX_PAD * scale);
    }
  );
});

describe("isZoomedIn", () => {
  it.each([
    [1, false],
    [1.004, false],
    [0.998, false],
    [1.2, true],
    [2, true],
  ])("reads zoom %d as zoomed in: %s", (zoom, zoomed) => {
    expect(isZoomedIn(zoom)).toBe(zoomed);
  });
});
