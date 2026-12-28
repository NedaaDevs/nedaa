import { parsePageWords } from "@/utils/enginePageWords";

const page = (qpc: string) => ({ "2:5:3": { rasm_uthmani: "x", qpc, search: "y", w: 1 } });

describe("parsePageWords", () => {
  it("gives each word's spelling by its key", () => {
    expect(parsePageWords(page("مِّن")).get("2:5:3")).toBe("مِّن");
  });

  // The Quran text font has no glyph for U+08F0 to U+08F2; it draws the open
  // tanween at the code points its own word list uses.
  it.each([
    ["\u08F0", "\u0657"],
    ["\u08F1", "\u065E"],
    ["\u08F2", "\u0656"],
  ])("spells an open tanween as the Quran font draws it (%#)", (source, drawn) => {
    expect(parsePageWords(page(`هُد${source}ى`)).get("2:5:3")).toBe(`هُد${drawn}ى`);
  });

  it.each([null, [], "text", { "2:5:3": {} }, { "2:5:3": { qpc: "" } }, { "2:5:3": null }])(
    "gives no words for malformed data (%#)",
    (raw) => {
      expect(parsePageWords(raw).size).toBe(0);
    }
  );
});
