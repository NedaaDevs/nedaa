import { TOTAL_PAGES } from "@/constants/Quran";
import { continuousSlots, pageMostInView } from "@/utils/continuousPage";
import { ReaderLayoutMode } from "@/utils/readerSpread";
import { enginePageBox, enginePagePlace, ordinaryFillSpacing } from "@/utils/enginePageBox";

// Each slot is 900 pt; the viewport is 800 pt.
const SLOT = 900;
const VIEW = 800;

describe("pageMostInView", () => {
  it.each([
    ["the first page at rest", 0, 1],
    ["the next page once the first shows 1 pt", 899, 2],
    ["the upper page covering more", SLOT - 401, 1],
    ["an exact half each, to the upper page", SLOT - 400, 1],
    ["the lower page covering more", SLOT - 399, 2],
    ["a page that fills the view", SLOT, 2],
    ["page 303 at rest", 302 * SLOT, 303],
  ])("gives %s", (_, offset, page) => {
    expect(pageMostInView(offset, SLOT, VIEW)).toBe(page);
  });

  it("stays on the last page at the end of the list", () => {
    expect(pageMostInView(TOTAL_PAGES * SLOT - VIEW, SLOT, VIEW)).toBe(TOTAL_PAGES);
  });

  it("stays within the mushaf past either end", () => {
    expect(pageMostInView(-120, SLOT, VIEW)).toBe(1);
    expect(pageMostInView(TOTAL_PAGES * SLOT + 500, SLOT, VIEW)).toBe(TOTAL_PAGES);
  });

  it("weighs three pages in a view taller than a slot", () => {
    // 300, 400 and 300 pt of pages 4, 5 and 6 show.
    expect(pageMostInView(1300, 400, 1000)).toBe(5);
    expect(pageMostInView(500, 400, 1000)).toBe(3);
  });

  it("holds the first page before the list is measured", () => {
    expect(pageMostInView(0, 0, 0)).toBe(1);
  });
});

describe("continuousSlots", () => {
  // The frame, the inset under it, whether the list runs over the inset, and
  // whether a whole page fits the room.
  const SIZES = [
    ["an iPhone 17 Pro", { width: 402, height: 874 }, 34, true, true],
    ["an iPhone SE", { width: 375, height: 667 }, 0, true, true],
    ["an iPhone 17 Pro Max", { width: 440, height: 956 }, 34, true, true],
    ["an iPad Air", { width: 820, height: 1180 }, 20, true, false],
    ["a phone on its side", { width: 874, height: 402 }, 21, true, false],
    ["Simple's frame between its bars", { width: 402, height: 707 }, 34, false, true],
  ] as const;

  // A slot's page number sits on its foot.
  const numberFoot = (page: number, offset: number, length: number) => page * length - offset;

  it.each(SIZES)("lands a page above the home indicator on %s", (_, frame, inset, under, fits) => {
    const foot = under ? inset : 0;
    const { box, length, room } = continuousSlots(frame, foot);
    expect(length <= room).toBe(fits);
    if (!fits) return;
    for (const page of [1, 311, TOTAL_PAGES - 1]) {
      const landed = (page - 1) * length;
      expect(numberFoot(page, landed, length)).toBeLessThanOrEqual(frame.height - foot);
      // The next page's head shows below it.
      expect(numberFoot(page, landed, length)).toBeGreaterThan(room - 1);
    }
    expect(box.w).toBe(Math.floor(Math.min(frame.width, frame.height)));
  });

  it.each(SIZES)("ends page 604 above the home indicator on %s", (_, frame, inset, under) => {
    const foot = under ? inset : 0;
    const { length, endOffset } = continuousSlots(frame, foot);
    expect(numberFoot(TOTAL_PAGES, endOffset, length)).toBe(frame.height - foot);
    // The list's foot room lets a plain scroll stop at the same place.
    const content = TOTAL_PAGES * length + foot;
    expect(content - frame.height).toBe(endOffset);
  });

  it("gives Simple's frame its whole height, with no inset taken twice", () => {
    const frame = { width: 402, height: 707 };
    expect(continuousSlots(frame, 0).length).toBe(frame.height);
  });

  it("spaces lines as Pages does on a 402 by 874 phone", () => {
    const frame = { width: 402, height: 874 };
    const pages = enginePageBox(
      enginePagePlace({ mode: ReaderLayoutMode.PHONE, isLarge: false, frame, bottomInset: 34 })
    );
    const { box } = continuousSlots(frame, 34);
    expect(box).toEqual(pages);
    expect(ordinaryFillSpacing(box)).toBeCloseTo(ordinaryFillSpacing(pages), 10);
  });
});
