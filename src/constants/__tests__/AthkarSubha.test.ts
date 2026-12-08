import { SUBHA_BEAD_INK } from "@/constants/AthkarSubha";
import { BRIGHTNESS, NEDAA_DARK, type Colour } from "@/constants/Palette";
import { isSourced, oklchToHex } from "@/test-helpers/oklch";

/** The app's own bead colours; package colours carry no oklch. */
const inks = Object.entries(SUBHA_BEAD_INK).flatMap(([brightness, ink]) =>
  Object.entries(ink).flatMap(([stop, entry]: [string, Colour]) =>
    isSourced(entry) ? [[`${brightness} ${stop}`, entry] as const] : []
  )
);

describe("SUBHA_BEAD_INK", () => {
  it.each(inks)("%s converts from its oklch source", (_name, entry) => {
    expect(oklchToHex(entry.oklch)).toBe(entry.hex);
  });

  it("colours a night bead's middle with the palette accent", () => {
    expect(SUBHA_BEAD_INK[BRIGHTNESS.DARK].mid).toBe(NEDAA_DARK.accent);
  });

  it("colours a bead in both brightnesses", () => {
    expect(Object.keys(SUBHA_BEAD_INK).sort()).toEqual(Object.values(BRIGHTNESS).sort());
  });
});
