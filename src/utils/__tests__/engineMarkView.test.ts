import { MUTASHABIHAT_DOT } from "@/constants/Quran";
import { MADINAH_KABIR_CROWN } from "@/utils/engineDress";
import { markInView, similarDotY } from "@/utils/engineMarkView";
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
  ayahNumberPath: 1,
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

// The image reader's dot clears its medallion's ink by 3 pt, as measured on
// device: its dot sits on the box, and the box stands 3 pt over the ink.
const IMAGE_READER_DOT_GAP = 3;

// Mark radii measured on device captures, in pt. A phone shows no larger page.
const MEASURED_R = { IPHONE: 13.9, IPAD_LARGER: 20.9 } as const;

describe("similarDotY", () => {
  const dotBottom = (m: typeof mark) => similarDotY(m) + MUTASHABIHAT_DOT.size / 2;
  const inkTop = (m: typeof mark) => m.cy - m.r - m.r * MADINAH_KABIR_CROWN;

  it.each([
    ["an iPhone page", MEASURED_R.IPHONE],
    ["an iPad's larger page", MEASURED_R.IPAD_LARGER],
    ["a small medallion", 6],
  ])("clears the crown's ink on %s by the image reader's gap", (_name, r) => {
    const m = { ...mark, cy: 120, r };
    expect(inkTop(m) - dotBottom(m)).toBeCloseTo(IMAGE_READER_DOT_GAP);
    expect(inkTop(m) - dotBottom(m)).toBeCloseTo(MUTASHABIHAT_DOT.gap);
  });

  it("lifts the dot with the medallion's size, not by a fixed amount", () => {
    const lift = (r: number) => 120 - r - similarDotY({ ...mark, cy: 120, r });
    expect(lift(MEASURED_R.IPAD_LARGER) - lift(MEASURED_R.IPHONE)).toBeCloseTo(
      (MEASURED_R.IPAD_LARGER - MEASURED_R.IPHONE) * MADINAH_KABIR_CROWN
    );
  });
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
