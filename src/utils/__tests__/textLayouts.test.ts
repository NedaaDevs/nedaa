import { textLayouts, textPageHeight, type MeasuredPage } from "@/utils/textLayouts";

const base = { pages: 5, size: 24, start: 60, gap: 10, estimate: 800 };
const measured = (...pages: [number, MeasuredPage][]) => new Map(pages);

describe("textLayouts", () => {
  it("takes the estimate for a page not measured yet", () => {
    const layouts = textLayouts({ ...base, measured: measured() });
    expect(layouts[2]).toEqual({ index: 2, offset: 60 + 2 * 810, length: 810 });
  });

  it("moves no page when one below it is measured", () => {
    const before = textLayouts({ ...base, measured: measured() });
    const after = textLayouts({ ...base, measured: measured([3, { height: 1234, size: 24 }]) });
    expect(after.slice(0, 3).map(({ offset }) => offset)).toEqual(
      before.slice(0, 3).map(({ offset }) => offset)
    );
  });

  it("starts each page where the one before it ends", () => {
    const layouts = textLayouts({ ...base, measured: measured([3, { height: 1234, size: 24 }]) });
    layouts.slice(1).forEach(({ offset }, i) => {
      expect(offset).toBe(layouts[i].offset + layouts[i].length);
    });
  });

  it("grows a page measured at a smaller size by the area of its text", () => {
    const layouts = textLayouts({
      ...base,
      size: 48,
      measured: measured([1, { height: 1000, size: 24 }]),
    });
    expect(layouts[0].length).toBe(4010);
  });
});

describe("textPageHeight", () => {
  // A full page measured 1910 pt on a 402 pt window at size 34.
  it("is close to a full page's measured height", () => {
    const height = textPageHeight({ size: 34, width: 402 });
    expect(Math.abs(height - 1910)).toBeLessThan(100);
  });

  it("is half as tall in twice the width", () => {
    const narrow = textPageHeight({ size: 34, width: 402 });
    expect(textPageHeight({ size: 34, width: 804 })).toBeCloseTo(narrow / 2);
  });
});
