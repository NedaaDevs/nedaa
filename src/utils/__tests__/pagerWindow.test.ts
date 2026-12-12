import { mountedPages } from "@/utils/pagerWindow";

describe("mountedPages", () => {
  it("mounts the page and its two neighbours", () => {
    expect(mountedPages(300)).toEqual([299, 300, 301]);
  });

  it("stops at the first and last pages", () => {
    expect(mountedPages(1)).toEqual([1, 2]);
    expect(mountedPages(604)).toEqual([603, 604]);
  });

  it("clamps a page outside the Mushaf", () => {
    expect(mountedPages(0)).toEqual([1, 2]);
    expect(mountedPages(700)).toEqual([603, 604]);
  });
});
