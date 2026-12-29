import { TOTAL_PAGES } from "@/constants/Quran";
import {
  firstLargeHeight,
  LARGEST_TEXT_STEP,
  largePageInView,
  largeTops,
  textGrowth,
} from "@/utils/largeSlots";

describe("the larger-text column", () => {
  it("places each page after the measured or estimated ones above it", () => {
    const tops = largeTops(new Map([[2, 900]]), 500, 20);
    expect(tops.slice(0, 4)).toEqual([0, 520, 1440, 1960]);
    expect(tops).toHaveLength(TOTAL_PAGES + 1);
  });

  it("grows the estimate with the step", () => {
    expect(firstLargeHeight(600, 0)).toBe(600);
    const steps = Array.from({ length: LARGEST_TEXT_STEP + 1 }, (_, step) => step);
    const heights = steps.map((step) => firstLargeHeight(600, step));
    heights.slice(1).forEach((h, i) => expect(h).toBeGreaterThan(heights[i]));
    expect(textGrowth(LARGEST_TEXT_STEP + 6)).toBe(textGrowth(LARGEST_TEXT_STEP));
  });

  it("names the page covering the most of the view", () => {
    const tops = largeTops(new Map([[1, 300]]), 1000, 0);
    expect(largePageInView(tops, 0, 500)).toBe(1);
    expect(largePageInView(tops, 100, 500)).toBe(2);
    expect(largePageInView(tops, 900, 500)).toBe(2);
    expect(largePageInView(tops, 1100, 500)).toBe(3);
    expect(largePageInView(tops, -50, 500)).toBe(1);
    expect(largePageInView(tops, tops[TOTAL_PAGES] + 80, 500)).toBe(TOTAL_PAGES);
  });
});
