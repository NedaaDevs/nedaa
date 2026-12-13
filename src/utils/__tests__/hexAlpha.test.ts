import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { clearOf, hexAlpha } from "@/utils/hexAlpha";

describe("hexAlpha", () => {
  it("writes a colour at an alpha as #RRGGBBAA", () => {
    expect(hexAlpha("#FFFFFF", 0.5)).toBe("#FFFFFF80");
    expect(hexAlpha("#DBBB56", 1)).toBe("#DBBB56FF");
    expect(hexAlpha("#DBBB56", 0)).toBe("#DBBB5600");
  });

  it("replaces an alpha the colour already has", () => {
    expect(hexAlpha("#FFFFFFCC", 0.3)).toBe("#FFFFFF4D");
  });
});

describe("clearOf", () => {
  it("clears a six-digit colour by its own channels", () => {
    expect(clearOf("#F3F0E9")).toBe("#F3F0E900");
  });

  it.each(["#FFF", "#F3F0E980", "F3F0E9", "#G3F0E9"])("gives transparent for %s", (hex) => {
    expect(clearOf(hex)).toBe("transparent");
  });

  it("clears every page colour by its own channels", () => {
    for (const { background } of Object.values(QURAN_THEME_COLORS)) {
      expect(clearOf(background)).toBe(`${background}00`);
    }
  });
});
