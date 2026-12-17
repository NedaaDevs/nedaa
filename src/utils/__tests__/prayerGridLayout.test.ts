import { PRAYER_CARD_LAYOUT } from "@/constants/PrayerCard";
import { TextSize, type TextSizeValue } from "@/enums/app";
import { DEVICE_CLASS } from "@/hooks/useDeviceClass";
import { prayerCardLayout, prayerGridColumns, spansRow } from "@/utils/prayerGridLayout";

describe("spansRow", () => {
  it("spans the last card when it is alone on its row", () => {
    expect([0, 1, 2, 3, 4].map((index) => spansRow(index, 5, 2))).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it("spans nothing when the cards fill their rows", () => {
    expect([0, 1, 2, 3].map((index) => spansRow(index, 4, 2))).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect([0, 1, 2, 3, 4].map((index) => spansRow(index, 5, 5)).some(Boolean)).toBe(false);
  });
});

describe("prayerGridColumns", () => {
  const { COMPACT, EXPANDED } = DEVICE_CLASS;

  it("sets two columns on a compact window", () => {
    expect(prayerGridColumns({ device: COMPACT, paired: false }, TextSize.DEFAULT, 5)).toBe(2);
  });

  it("puts every prayer in one row on an expanded window", () => {
    expect(prayerGridColumns({ device: EXPANDED, paired: false }, TextSize.DEFAULT, 5)).toBe(5);
  });

  // A pane beside another is a phone page's width, whatever the window's class.
  it.each([COMPACT, EXPANDED])(
    "sets two columns in a pane beside another on a %s window",
    (device) => {
      expect(prayerGridColumns({ device, paired: true }, TextSize.DEFAULT, 5)).toBe(2);
    }
  );

  it("goes back to two columns at a large text size, so no time wraps", () => {
    for (const size of Object.values(TextSize).filter((size) => size !== TextSize.DEFAULT)) {
      expect(prayerGridColumns({ device: EXPANDED, paired: false }, size, 5)).toBe(2);
    }
  });
});

describe("prayerCardLayout", () => {
  const { CELL, STACKED, JOINED } = PRAYER_CARD_LAYOUT;
  const layouts = (count: number, columns: number, textSize: TextSizeValue) =>
    Array.from({ length: count }, (_, index) => prayerCardLayout(index, count, columns, textSize));

  it("joins only the last card left alone under two columns", () => {
    expect(layouts(5, 2, TextSize.DEFAULT)).toEqual([CELL, CELL, CELL, CELL, JOINED]);
    expect(layouts(6, 2, TextSize.DEFAULT)).toEqual([CELL, CELL, CELL, CELL, CELL, CELL]);
    expect(layouts(7, 2, TextSize.DEFAULT).at(-1)).toBe(JOINED);
  });

  it.each([TextSize.LARGE, TextSize.XLARGE, TextSize.MAX])(
    "keeps the name over the time at the %s text size",
    (size) => {
      expect(layouts(5, 2, size)).toEqual([CELL, CELL, CELL, CELL, CELL]);
    }
  );

  it("stacks every card in one long row, joining none", () => {
    expect(layouts(5, 5, TextSize.DEFAULT)).toEqual(Array(5).fill(STACKED));
    expect(layouts(6, 6, TextSize.DEFAULT)).toEqual(Array(6).fill(STACKED));
  });

  // Four in three columns leave one alone, with no half to line up under.
  it("joins nothing under more than two columns", () => {
    expect(layouts(4, 3, TextSize.DEFAULT)).toEqual(Array(4).fill(STACKED));
  });

  it("keeps a lone preview card a plain one", () => {
    expect(layouts(1, 1, TextSize.DEFAULT)).toEqual([CELL]);
  });
});
