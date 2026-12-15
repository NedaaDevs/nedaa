import { EngineScheme, HIDE_ACTION, HIDE_MASK_MODE, PageTone } from "@/enums/quranReader";
import { contrast } from "@/utils/colourContrast";
import { engineThemeFor } from "@/utils/engineTheme";
import {
  ayahHidden,
  coveredAyahs,
  coveredMask,
  hiddenInView,
  hiddenWordColor,
  hideMask,
  hideReducer,
  type PageWord,
  wordHidden,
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
const nextAyah = (state: ReturnType<typeof hideReducer>, inView: readonly PageWord[] = words) =>
  hideReducer(state, { type: HIDE_ACTION.NEXT_AYAH, words: inView });

// A page that ends at 2:5, and the page after it, from 2:6.
const endsAt5: PageWord[] = [
  { index: 0, surah: 2, ayah: 4, word: 1 },
  { index: 1, surah: 2, ayah: 4, word: 2 },
  { index: 2, surah: 2, ayah: 5, word: 1 },
  { index: 3, surah: 2, ayah: 5, word: 2 },
];
const from6: PageWord[] = [
  { index: 0, surah: 2, ayah: 6, word: 1 },
  { index: 1, surah: 2, ayah: 7, word: 1 },
  { index: 2, surah: 2, ayah: 7, word: 2 },
];
const at = (surah: number, ayah: number) =>
  hideReducer(null, { type: HIDE_ACTION.START, from: { surah, ayah } });

describe("hideReducer and hideMask", () => {
  it("shows the page whole while not hiding", () => {
    expect(hideMask(null, words)).toBeNull();
  });

  it("hides from the first word of the ayah it starts at", () => {
    const from7 = hideReducer(null, { type: HIDE_ACTION.START, from: { surah: 1, ayah: 7 } });
    expect(hideMask(from7, words)).toEqual({ from: 3, mode: HIDE_MASK_MODE });
  });

  it("shows exactly one more word on each next word", () => {
    expect(hideMask(start, words)).toEqual({ from: 0, mode: HIDE_MASK_MODE });
    expect(hideMask(nextWord(start), words)).toEqual({ from: 1, mode: HIDE_MASK_MODE });
    expect(hideMask(nextWord(nextWord(start)), words)).toEqual({ from: 2, mode: HIDE_MASK_MODE });
  });

  it("shows the rest of the ayah on next ayah", () => {
    const state = nextAyah(nextWord(start));
    expect(hideMask(state, words)).toEqual({ from: 3, mode: HIDE_MASK_MODE });
  });

  it("keeps the next page hidden once this page is all shown", () => {
    let state = start;
    for (let i = 0; i < words.length; i++) state = nextWord(state);
    expect(hideMask(state, words)).toBeNull();
    expect(hideMask(state, nextPage)).toEqual({ from: 0, mode: HIDE_MASK_MODE });
  });

  it("does nothing on next word when no word in view is hidden", () => {
    let state = start;
    for (let i = 0; i < words.length; i++) state = nextWord(state);
    expect(nextWord(state)).toBe(state);
  });

  it("carries next ayah over the end of a surah", () => {
    const from7 = hideReducer(null, { type: HIDE_ACTION.START, from: { surah: 1, ayah: 7 } });
    const state = nextAyah(from7, [...words, ...nextPage]);
    expect(hideMask(state, words)).toBeNull();
    expect(hideMask(state, nextPage)).toEqual({ from: 0, mode: HIDE_MASK_MODE });
  });

  describe("next ayah past the end of the view", () => {
    it("stops at the end of a single page and keeps the next page hidden", () => {
      const shown = nextAyah(at(2, 5), endsAt5);
      expect(hideMask(shown, endsAt5)).toBeNull();
      expect(hiddenInView(shown, endsAt5)).toBe(false);

      // More presses change nothing: the next page still starts hidden.
      const pressedOn = nextAyah(nextAyah(nextAyah(shown, endsAt5), endsAt5), endsAt5);
      expect(pressedOn).toBe(shown);
      expect(hideMask(pressedOn, from6)).toEqual({ from: 0, mode: HIDE_MASK_MODE });
    });

    it("crosses into the second page of a spread, and stops at its end", () => {
      const spread = [...endsAt5, ...from6];
      const into6 = nextAyah(at(2, 5), spread);
      expect(hideMask(into6, endsAt5)).toBeNull();
      expect(hideMask(into6, from6)).toEqual({ from: 0, mode: HIDE_MASK_MODE });

      const done = nextAyah(nextAyah(nextAyah(into6, spread), spread), spread);
      expect(hiddenInView(done, spread)).toBe(false);
      expect(nextAyah(done, spread)).toBe(done);
      expect(hideMask(done, [{ index: 0, surah: 2, ayah: 8, word: 1 }])).toEqual({
        from: 0,
        mode: HIDE_MASK_MODE,
      });
    });
  });

  describe("an ayah that runs on to the next page", () => {
    // 2:9 starts on this page and ends on the next.
    const here: PageWord[] = [
      { index: 0, surah: 2, ayah: 8, word: 1 },
      { index: 1, surah: 2, ayah: 9, word: 1 },
      { index: 2, surah: 2, ayah: 9, word: 2 },
    ];
    const there: PageWord[] = [
      { index: 0, surah: 2, ayah: 9, word: 3 },
      { index: 1, surah: 2, ayah: 10, word: 1 },
    ];
    const midAyah = hideReducer(at(2, 9), { type: HIDE_ACTION.NEXT_WORD, words: here });

    it("shows the rest of the ayah here and keeps its next part hidden", () => {
      const state = nextAyah(midAyah, here);
      expect(hideMask(state, here)).toBeNull();
      expect(hideMask(state, there)).toEqual({ from: 0, mode: HIDE_MASK_MODE });
    });

    it("shows its last word here and keeps its next part hidden", () => {
      const state = hideReducer(midAyah, { type: HIDE_ACTION.NEXT_WORD, words: here });
      expect(hideMask(state, here)).toBeNull();
      expect(hideMask(state, there)).toEqual({ from: 0, mode: HIDE_MASK_MODE });
    });

    it("counts the ayah hidden until its last part shows", () => {
      expect(ayahHidden(nextAyah(midAyah, here), { surah: 2, ayah: 9 })).toBe(true);
      expect(ayahHidden(nextAyah(midAyah, here), { surah: 2, ayah: 8 })).toBe(false);
      expect(ayahHidden(null, { surah: 2, ayah: 9 })).toBe(false);
    });
  });

  it("counts an ayah shown once the word after its known last one is next", () => {
    const pastEnd = hideReducer(null, { type: HIDE_ACTION.START, from: { surah: 2, ayah: 9 } });
    const after = { cursor: { surah: 2, ayah: 9, word: 4 } };
    expect(ayahHidden(after, { surah: 2, ayah: 9 }, 3)).toBe(false);
    expect(ayahHidden(after, { surah: 2, ayah: 9 })).toBe(true);
    expect(ayahHidden(pastEnd, { surah: 2, ayah: 9 }, 3)).toBe(true);
  });

  it.each([
    ["the first hidden word", { surah: 2, ayah: 9, word: 2 }, true],
    ["a later word of its ayah", { surah: 2, ayah: 9, word: 5 }, true],
    ["a word of a later ayah", { surah: 2, ayah: 10, word: 1 }, true],
    ["the word before it", { surah: 2, ayah: 9, word: 1 }, false],
    ["a word of an earlier ayah", { surah: 2, ayah: 8, word: 7 }, false],
  ])("says whether %s is under a bar", (_, word, hidden) => {
    expect(wordHidden({ cursor: { surah: 2, ayah: 9, word: 2 } }, word)).toBe(hidden);
  });

  it("finds no word under a bar while not hiding", () => {
    expect(wordHidden(null, { surah: 2, ayah: 9, word: 2 })).toBe(false);
  });

  it("covers a page whose words are unknown, unless all of it comes before", () => {
    const covered = { from: 0, mode: HIDE_MASK_MODE };
    const from7 = hideReducer(null, { type: HIDE_ACTION.START, from: { surah: 1, ayah: 7 } });
    expect(coveredMask(from7, { surah: 1, ayah: 7 })).toEqual(covered);
    expect(coveredMask(from7, null)).toEqual(covered);
    expect(coveredMask(from7, { surah: 1, ayah: 6 })).toBeNull();
    expect(coveredMask(null, { surah: 1, ayah: 7 })).toBeNull();
  });

  it("knows whether any word in view is still hidden", () => {
    expect(hiddenInView(null, words)).toBe(false);
    expect(hiddenInView(start, words)).toBe(true);
    expect(hiddenInView(start, [])).toBe(false);
  });

  it("stops hiding on show all", () => {
    expect(hideReducer(start, { type: HIDE_ACTION.SHOW_ALL })).toBeNull();
  });

  it("ignores next word and next ayah while not hiding", () => {
    expect(nextWord(null)).toBeNull();
    expect(nextAyah(null)).toBeNull();
  });
});

describe("coveredAyahs", () => {
  it("covers no ayah while not hiding", () => {
    expect(coveredAyahs(null, words).size).toBe(0);
  });

  it("covers each ayah with a hidden word in view", () => {
    expect([...coveredAyahs(start, words)]).toEqual(["1:6", "1:7"]);
    // One word of 1:6 still hidden keeps it covered.
    expect([...coveredAyahs(nextWord(nextWord(start)), words)]).toEqual(["1:6", "1:7"]);
    expect([...coveredAyahs(nextAyah(start), words)]).toEqual(["1:7"]);
  });

  it("covers none once every word in view is shown", () => {
    expect(coveredAyahs(at(2, 1), words).size).toBe(0);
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
