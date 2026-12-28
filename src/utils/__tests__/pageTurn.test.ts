import { draggedPosition } from "@/utils/pageTurn";

describe("draggedPosition", () => {
  it("follows the finger between a page and its neighbours", () => {
    expect(draggedPosition(10.4, 10, 604)).toBe(10.4);
    expect(draggedPosition(9.2, 10, 604)).toBe(9.2);
  });

  it("reaches one page and no further", () => {
    expect(draggedPosition(11.6, 10, 604)).toBe(11);
    expect(draggedPosition(8.1, 10, 604)).toBe(9);
  });

  it("gives only a little past the first and last page", () => {
    expect(draggedPosition(0.6, 1, 604)).toBeCloseTo(0.9);
    expect(draggedPosition(604.4, 604, 604)).toBeCloseTo(604.1);
  });
});
