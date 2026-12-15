import {
  COAST_STEP_MAX_MS,
  coastHandsOver,
  coastSpeed,
} from "@/components/quran/engine/coastHandOver";

// Speeds are in points a second down the column; a negative one moves up.
describe("coastHandsOver", () => {
  it.each([
    // speed, glide, hands over
    [0, 13, true],
    [19, 13, true],
    [20, 13, true],
    [21, 13, false],
    [-20, 13, true],
    [-21, 13, false],
    [-19, 25, true],
    [25, 25, true],
    [26, 25, false],
    [-25, 25, false],
    [6, 6, true],
    [500, 13, false],
    [-500, 13, false],
  ])("a coast at %p with the glide at %p hands over: %p", (speed, glide, hands) => {
    expect(coastHandsOver(speed, glide)).toBe(hands);
  });

  it.each([0, 5, -5, 500])("lets a coast at %p run out with no glide", (speed) => {
    expect(coastHandsOver(speed, null)).toBe(false);
  });
});

// A decay moves at most COAST_STEP_MAX_MS in one step, so a longer frame
// measures the step it took, not the time the frame lasted.
describe("coastSpeed", () => {
  it.each([
    // moved, ms, speed
    [16, 16, 1000],
    [-8, 16, -500],
    [0.4, 16, 25],
    [32, COAST_STEP_MAX_MS, 500],
    [32, 200, 500],
  ])("%p points in %p ms is %p points a second", (moved, ms, speed) => {
    expect(coastSpeed(moved, ms)).toBeCloseTo(speed);
  });
});
