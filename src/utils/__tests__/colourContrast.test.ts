import { readableInk } from "@/utils/colourContrast";

describe("readableInk", () => {
  it("takes the first ink that reads, not the strongest", () => {
    expect(readableInk("#FFFFFF", ["#EEEEEE", "#555555", "#000000"], 4.5)).toBe("#555555");
  });

  it("takes the strongest when none reads", () => {
    expect(readableInk("#777777", ["#888888", "#FFFFFF", "#666666"], 7)).toBe("#FFFFFF");
  });

  it("takes the only ink, even one that does not read", () => {
    expect(readableInk("#777777", ["#888888"], 7)).toBe("#888888");
  });

  it("refuses an empty list of inks when it compiles", () => {
    // @ts-expect-error -- the list needs at least one ink
    const none = () => readableInk("#777777", [], 7);
    expect(none).toThrow(TypeError);
  });
});
