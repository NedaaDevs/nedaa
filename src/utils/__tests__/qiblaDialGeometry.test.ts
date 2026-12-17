import { getQiblaDialSize, polarPoint, wedgePath } from "@/utils/qiblaDialGeometry";

const round = ({ x, y }: { x: number; y: number }) => ({
  x: Math.round(x * 1000) / 1000,
  y: Math.round(y * 1000) / 1000,
});

describe("polarPoint", () => {
  // Bearings run clockwise from the top, as on a compass; y grows downward.
  it.each([
    [0, { x: 100, y: 50 }],
    [90, { x: 150, y: 100 }],
    [180, { x: 100, y: 150 }],
    [270, { x: 50, y: 100 }],
    [-90, { x: 50, y: 100 }],
    [450, { x: 150, y: 100 }],
  ])("puts bearing %p at %p", (bearing, expected) => {
    expect(round(polarPoint(100, 50, bearing))).toEqual(expected);
  });
});

describe("wedgePath", () => {
  it("draws a ring sector clockwise along the outer arc and back along the inner", () => {
    expect(wedgePath({ center: 100, inner: 20, outer: 50, bearing: 0, halfWidth: 90 })).toBe(
      "M 50 100 A 50 50 0 0 1 150 100 L 120 100 A 20 20 0 0 0 80 100 Z"
    );
  });

  it("takes the large arc only past a half circle", () => {
    const narrow = wedgePath({ center: 0, inner: 1, outer: 2, bearing: 0, halfWidth: 45 });
    expect(narrow).toContain(" 0 0 1 ");
    const wide = wedgePath({ center: 0, inner: 1, outer: 2, bearing: 0, halfWidth: 100 });
    expect(wide).toContain(" 0 1 1 ");
  });
});

describe("getQiblaDialSize", () => {
  it.each([
    // A phone: the column less both gutters, capped at the compact maximum.
    [{ availableWidth: 390, gutter: 20, expanded: false }, 320],
    [{ availableWidth: 320, gutter: 20, expanded: false }, 280],
    // Expanded: a wide window still stops at the expanded maximum.
    [{ availableWidth: 1024, gutter: 20, expanded: true }, 340],
    // A split-screen sliver: the dial keeps a usable size.
    [{ availableWidth: 200, gutter: 20, expanded: false }, 200],
  ])("sizes %p to %p", (input, expected) => {
    expect(getQiblaDialSize(input)).toBe(expected);
  });
});
