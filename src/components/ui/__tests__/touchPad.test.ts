import { getTokenValue } from "tamagui";

import { touchBox, touchFloor, touchPad } from "@/components/ui/pressable/touchPad";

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
