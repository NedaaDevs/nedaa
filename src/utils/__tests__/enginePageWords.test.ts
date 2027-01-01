import { parsePageWords, parseSpokenAyahs } from "@/utils/enginePageWords";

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

describe("parseSpokenAyahs", () => {
  it("joins each ayah's words in the plain spelling, in word order", () => {
    const spoken = parseSpokenAyahs({
      "2:5:10": { rasm_imlai: "الْمُفْلِحُونَ" },
      "2:5:9": { rasm_imlai: "هُمُ" },
      "2:6:1": { rasm_imlai: "إِنَّ" },
    });
    expect([...spoken]).toEqual([
      ["2:5", "هُمُ الْمُفْلِحُونَ"],
      ["2:6", "إِنَّ"],
    ]);
  });

  it("leaves out an ayah with a word it cannot read, never a shorter ayah", () => {
    const spoken = parseSpokenAyahs({
      "2:5:1": { rasm_imlai: "أُولَئِكَ" },
      "2:5:2": {},
      "2:6:1": { rasm_imlai: "إِنَّ" },
    });
    expect([...spoken.keys()]).toEqual(["2:6"]);
  });

  it.each([null, [], "text"])("gives none for malformed data (%#)", (raw) => {
    expect(parseSpokenAyahs(raw).size).toBe(0);
  });
});
