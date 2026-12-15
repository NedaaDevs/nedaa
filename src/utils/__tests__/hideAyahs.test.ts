import { EngineScheme, PageTone } from "@/enums/quranReader";
import { contrast } from "@/utils/colourContrast";
import { engineThemeFor } from "@/utils/engineTheme";
import {
  HIDE_ACTION,
  hiddenWordColor,
  hideMask,
  hideReducer,
  type PageWord,
} from "@/utils/hideAyahs";

// Al-Fatiha 1:6-7 as a page lists them: 1:6 has 3 words, 1:7 has 4.
const words: PageWord[] = [
  { index: 0, surah: 1, ayah: 6, word: 1 },
  { index: 1, surah: 1, ayah: 6, word: 2 },
  { index: 2, surah: 1, ayah: 6, word: 3 },
  { index: 3, surah: 1, ayah: 7, word: 1 },
  { index: 4, surah: 1, ayah: 7, word: 2 },
  { index: 5, surah: 1, ayah: 7, word: 3 },
  { index: 6, surah: 1, ayah: 7, word: 4 },
];
// The next page: Al-Baqarah 2:1-2.
const nextPage: PageWord[] = [
  { index: 0, surah: 2, ayah: 1, word: 1 },
  { index: 1, surah: 2, ayah: 2, word: 1 },
];

const start = hideReducer(null, { type: HIDE_ACTION.START, from: { surah: 1, ayah: 6 } });
const nextWord = (state: ReturnType<typeof hideReducer>) =>
  hideReducer(state, { type: HIDE_ACTION.NEXT_WORD, words });

describe("hideReducer and hideMask", () => {
  it("shows the page whole while not hiding", () => {
    expect(hideMask(null, words)).toBeNull();
  });

  it("hides from the first word of the ayah it starts at", () => {
    const from7 = hideReducer(null, { type: HIDE_ACTION.START, from: { surah: 1, ayah: 7 } });
    expect(hideMask(from7, words)).toEqual({ from: 3, mode: "block" });
  });

  it("shows exactly one more word on each next word", () => {
    expect(hideMask(start, words)).toEqual({ from: 0, mode: "block" });
    expect(hideMask(nextWord(start), words)).toEqual({ from: 1, mode: "block" });
    expect(hideMask(nextWord(nextWord(start)), words)).toEqual({ from: 2, mode: "block" });
  });

  it("shows the rest of the ayah on next ayah", () => {
    const state = hideReducer(nextWord(start), { type: HIDE_ACTION.NEXT_AYAH });
    expect(hideMask(state, words)).toEqual({ from: 3, mode: "block" });
  });

  it("keeps the next page hidden once this page is all shown", () => {
    let state = start;
    for (let i = 0; i < words.length; i++) state = nextWord(state);
    expect(hideMask(state, words)).toBeNull();
    expect(hideMask(state, nextPage)).toEqual({ from: 0, mode: "block" });
  });

  it("does nothing on next word when no word in view is hidden", () => {
    let state = start;
    for (let i = 0; i < words.length; i++) state = nextWord(state);
    expect(nextWord(state)).toBe(state);
  });

  it("carries next ayah over the end of a surah", () => {
    const from7 = hideReducer(null, { type: HIDE_ACTION.START, from: { surah: 1, ayah: 7 } });
    const state = hideReducer(from7, { type: HIDE_ACTION.NEXT_AYAH });
    expect(hideMask(state, words)).toBeNull();
    expect(hideMask(state, nextPage)).toEqual({ from: 0, mode: "block" });
  });

  it("stops hiding on show all", () => {
    expect(hideReducer(start, { type: HIDE_ACTION.SHOW_ALL })).toBeNull();
  });

  it("ignores next word and next ayah while not hiding", () => {
    expect(nextWord(null)).toBeNull();
    expect(hideReducer(null, { type: HIDE_ACTION.NEXT_AYAH })).toBeNull();
  });
});

describe("hiddenWordColor", () => {
  const looks = Object.values(PageTone).flatMap((tone) =>
    Object.values(EngineScheme).map((scheme) => ({ tone, scheme }))
  );

  it.each(looks)("draws a bar the eye finds on the %o paper", (look) => {
    const colors = engineThemeFor(look);
    const bar = hiddenWordColor(colors);
    expect(contrast(bar, colors.paperColor)).toBeGreaterThanOrEqual(1.2);
    // Still a quiet grey: far nearer the paper than the ink.
    expect(contrast(bar, colors.paperColor)).toBeLessThan(contrast(bar, colors.defaultInk));
  });
});
