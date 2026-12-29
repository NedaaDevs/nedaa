import { recitedLineIn } from "@/utils/recitedLine";

const SURAH = 112;
const ayahs = [
  { surah: SURAH, ayah: 1, text: "قل هو الله أحد" },
  { surah: SURAH, ayah: 2, text: "الله الصمد" },
];
const lines = [
  { text: "قل هو الله", y: 0, height: 40 },
  { text: "أحد \u06dd١ الله", y: 40, height: 40 },
  { text: "الصمد ۚ \u06dd٢", y: 80, height: 40 },
];
const lineOf = (ayah: number, word: number) =>
  recitedLineIn(lines, ayahs, { surah: SURAH, ayah }, word)?.y ?? null;

describe("recitedLineIn", () => {
  it.each([
    [1, 1, 0],
    [1, 3, 0],
    [1, 4, 40],
    [2, 1, 40],
    [2, 2, 80],
  ])("finds ayah %i, word %i, past the marks between words", (ayah, word, y) => {
    expect(lineOf(ayah, word)).toBe(y);
  });

  it("knows no line for an ayah or a word the block lacks", () => {
    expect(lineOf(3, 1)).toBeNull();
    expect(lineOf(2, 9)).toBeNull();
  });
});
