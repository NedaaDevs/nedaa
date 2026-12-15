import { COAST_HAND_OVER_PT_S, coastHandsOver } from "@/components/quran/engine/coastHandOver";

// Speeds are in points a second down the column; a negative one moves up.
describe("coastHandsOver", () => {
  it("hands over at 20 points a second", () => {
    expect(COAST_HAND_OVER_PT_S).toBe(20);
  });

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
