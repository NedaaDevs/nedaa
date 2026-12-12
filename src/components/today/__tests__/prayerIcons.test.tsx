import { render } from "@testing-library/react-native";

import { PRAYER_ICONS } from "@/components/today/prayerIcons";
import { PRAYER_ID } from "@/constants/Prayer";

describe("PRAYER_ICONS", () => {
  it("gives each of the five prayers a glyph of its own", () => {
    const glyphs = Object.values(PRAYER_ID).map((id) => PRAYER_ICONS[id]);

    expect(glyphs.every(Boolean)).toBe(true);
    expect(new Set(glyphs).size).toBe(Object.values(PRAYER_ID).length);
  });

  it("holds the five prayers only; sunrise is listed under Other Times", () => {
    expect(Object.keys(PRAYER_ICONS).sort()).toEqual(Object.values(PRAYER_ID).sort());
  });

  it("draws each glyph at the size, colour and stroke it is given", async () => {
    for (const Glyph of Object.values(PRAYER_ICONS)) {
      const { toJSON } = await render(<Glyph size={18} color="#123456" strokeWidth={1.3} />);
      const tree = JSON.stringify(toJSON());
      expect(tree).toContain('"stroke":"#123456"');
      expect(tree).toContain('"strokeWidth":1.3');
      expect(tree).toContain('"width":18');
    }
  });
});
