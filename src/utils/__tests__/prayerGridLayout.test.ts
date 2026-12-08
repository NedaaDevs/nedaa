import { TextSize } from "@/enums/app";
import { DEVICE_CLASS } from "@/hooks/useDeviceClass";
import { prayerGridColumns, spansRow } from "@/utils/prayerGridLayout";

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
  it("sets two columns on a compact window", () => {
    expect(prayerGridColumns(DEVICE_CLASS.COMPACT, TextSize.DEFAULT, 5)).toBe(2);
  });

  it("puts every prayer in one row on an expanded window", () => {
    expect(prayerGridColumns(DEVICE_CLASS.EXPANDED, TextSize.DEFAULT, 5)).toBe(5);
  });

  it("goes back to two columns at a large text size, so no time wraps", () => {
    for (const size of Object.values(TextSize).filter((size) => size !== TextSize.DEFAULT)) {
      expect(prayerGridColumns(DEVICE_CLASS.EXPANDED, size, 5)).toBe(2);
    }
  });
});
