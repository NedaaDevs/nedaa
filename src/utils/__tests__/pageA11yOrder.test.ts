import { PAGE_A11Y_PART, pageA11yId, pageA11yOrder, unitA11yOrder } from "@/utils/pageA11yOrder";

const id = pageA11yId;
const { PAGE, HEAD, AYAHS, TURNER } = PAGE_A11Y_PART;

describe("pageA11yOrder", () => {
  it("reads a page's head, then its ayahs, then the turner at its foot", () => {
    expect(pageA11yOrder(7, true)).toEqual([id(7, HEAD), id(7, AYAHS), id(7, TURNER)]);
  });

  it("leaves out a head drawn outside the page", () => {
    expect(pageA11yOrder(7, false)).toEqual([id(7, AYAHS), id(7, TURNER)]);
  });
});

describe("unitA11yOrder", () => {
  it.each([
    ["one page", [7], false, [id(7, PAGE)]],
    ["a spread placed right page first", [3, 2], false, [id(2, PAGE), id(3, PAGE)]],
    ["a spread placed left page first", [2, 3], false, [id(2, PAGE), id(3, PAGE)]],
    [
      "a scrolling spread, each head before its page",
      [3, 2],
      true,
      [id(2, HEAD), id(2, PAGE), id(3, HEAD), id(3, PAGE)],
    ],
    ["one scrolling page", [7], true, [id(7, HEAD), id(7, PAGE)]],
  ])("reads %s in page order", (_, pages, headsOutside, order) => {
    expect(unitA11yOrder(pages, headsOutside)).toEqual(order);
  });

  it.each([true, false])("names every part once across a spread and its pages", (outside) => {
    const pages = [3, 2];
    const ids = [
      ...unitA11yOrder(pages, outside),
      ...pages.flatMap((p) => pageA11yOrder(p, !outside)),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
