import { getTokenValue } from "tamagui";

import { touchBox, touchFloor, touchPad, touchShare } from "@/components/ui/pressable/touchPad";

import "../../../../tamagui.config";

describe("touchPad", () => {
  const floor = () => getTokenValue("$target", "size");

  it.each([16, 24, 36, 40])("grows a %ipt mark's box to the floor", (drawn) => {
    const { padding } = touchPad(drawn);
    expect(drawn + 2 * padding).toBe(floor());
  });

  it.each([16, 24, 36])("gives the growth back to the layout around a %ipt mark", (drawn) => {
    const { padding, margin } = touchPad(drawn);
    expect(drawn + 2 * padding + 2 * margin).toBe(drawn);
  });

  it.each([44, 56])("leaves a %ipt mark as drawn", (drawn) => {
    expect(touchPad(drawn)).toEqual({ padding: 0, margin: 0 });
  });

  it.each([36, 40])("draws a %ipt box at the floor and keeps its footprint", (side) => {
    const { width, height, margin, alignItems, justifyContent } = touchBox(side);
    expect([width, height]).toEqual([floor(), floor()]);
    expect([alignItems, justifyContent]).toEqual(["center", "center"]);
    expect(width + 2 * margin).toBe(side);
  });

  it.each([44, 56])("leaves a %ipt box at its own side", (side) => {
    expect(touchBox(side)).toMatchObject({ width: side, height: side, margin: 0 });
  });

  it("holds a row that draws its own height at the floor", () => {
    expect(touchFloor()).toEqual({ minHeight: floor(), minWidth: floor() });
  });
});

const SHARE_FLOOR = getTokenValue("$target", "size");
const SHARE_LEAST = getTokenValue("$9", "size");

// Row widths are the phone's width less the sheet's two 16 pt sides.
describe("touchShare", () => {
  it.each([
    ["393 pt phone, four colours and +3", 361, 5, SHARE_FLOOR],
    ["393 pt phone, all seven colours", 361, 7, SHARE_FLOOR],
    ["320 pt phone, four colours and +3", 288, 5, SHARE_FLOOR],
    ["320 pt phone, all seven colours", 288, 7, 41],
    ["a row too narrow for nine", 288, 9, SHARE_LEAST],
    ["a row not measured yet", null, 7, SHARE_FLOOR],
  ])("%s", (_name, row, count, width) => {
    expect(touchShare(row, count)).toBe(width);
  });

  it("tiles the row when there is room, and never goes under the least", () => {
    for (const row of [288, 320, 361, 600]) {
      for (let count = 1; count <= 9; count += 1) {
        const width = touchShare(row, count);
        expect(width).toBeLessThanOrEqual(SHARE_FLOOR);
        expect(width).toBeGreaterThanOrEqual(SHARE_LEAST);
        if (width > SHARE_LEAST) expect(width * count).toBeLessThanOrEqual(row);
      }
    }
  });
});
