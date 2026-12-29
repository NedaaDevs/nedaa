import { followOffset } from "@/utils/followScroll";

const view = 1000;

describe("followOffset", () => {
  it("stays put while the line is inside the band", () => {
    expect(followOffset({ top: 300, bottom: 340, offset: 0, view, end: 5000 })).toBeNull();
  });

  it("brings a line past the band to its resting place", () => {
    const to = followOffset({ top: 900, bottom: 940, offset: 0, view, end: 5000 });
    expect(to).toBe(700);
  });

  it("stops at both ends of the page", () => {
    expect(followOffset({ top: 1900, bottom: 1940, offset: 0, view, end: 600 })).toBe(600);
    expect(followOffset({ top: 10, bottom: 40, offset: 500, view, end: 600 })).toBe(0);
  });
});
