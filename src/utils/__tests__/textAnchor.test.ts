import { anchorOffset } from "@/utils/textAnchor";

const line = { top: 900, bottom: 940 };

it("puts the middle of the line back at the fingers' height", () => {
  expect(anchorOffset(line, 300)).toBe(620);
});

it("never scrolls above the page's top", () => {
  expect(anchorOffset({ top: 10, bottom: 50 }, 300)).toBe(0);
});
