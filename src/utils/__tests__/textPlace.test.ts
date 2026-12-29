import { offsetAt, placeOf } from "@/utils/textPlace";

const view = 100;
// The content's top once the list has scrolled by 5000.
const content = view - 5000;

describe("the reading place through a text size change", () => {
  it("keeps the share of the page above the view's top", () => {
    const place = placeOf({ top: view - 500, height: 2000 }, view);
    // The page grew to 3000 and its top has not moved: a quarter in is 750.
    const to = offsetAt({ place, page: { top: view - 500, height: 3000 }, content });
    expect(to).toBe(5250);
  });

  it("follows the page when the pages above it change height", () => {
    const place = placeOf({ top: view - 500, height: 2000 }, view);
    const to = offsetAt({ place, page: { top: view - 1500, height: 2000 }, content });
    expect(to).toBe(4000);
  });

  it("keeps a page that starts below the view's top where it starts", () => {
    const place = placeOf({ top: view + 40, height: 2000 }, view);
    const to = offsetAt({ place, page: { top: view + 340, height: 3000 }, content });
    expect(to).toBe(5300);
  });

  it("reads the same offset however far the list has scrolled", () => {
    const place = placeOf({ top: view - 500, height: 2000 }, view);
    const at = (scrolled: number) =>
      offsetAt({
        place,
        page: { top: 9000 - scrolled, height: 2000 },
        content: view - scrolled,
      });
    expect(at(0)).toBe(at(7000));
  });

  it("never asks for a place before the start", () => {
    const place = placeOf({ top: view + 40, height: 2000 }, view);
    expect(offsetAt({ place, page: { top: view, height: 1000 }, content: view - 10 })).toBe(0);
  });
});
