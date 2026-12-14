import { LAYER, LETTER_PART, Sel } from "@quran.ws/qvp-react-native";

import {
  TAJWEED_FAMILY,
  type TajweedEntry,
  type TajweedPalette,
} from "@/constants/tajweedFamilies";
import { PAGE_456_ENTRIES, PAGE_456_MARK_COUNTS } from "@/utils/__tests__/fixtures/tajweed/page456";
import { ayahTajweedFamilies, tajweedRules } from "@/utils/engineTajweed";
import { ayahKey } from "@/utils/quranVerse";

// Jest substitutes the selector constructors because the SDK loads its native module on import.
jest.mock("@quran.ws/qvp-react-native", () => ({
  LAYER: { THEME: 10 },
  LETTER_PART: { BODY_AND_DOTS: 1 },
  Sel: {
    letter: (a: number, b: number, c: number) => ({ selector: 16, a, b, c }),
    letterMark: (a: number, b: number, c: number) => ({ selector: 17, a, b, c }),
  },
}));

const PALETTE: TajweedPalette = {
  [TAJWEED_FAMILY.BLUE]: "test-blue",
  [TAJWEED_FAMILY.DARK_RED]: "test-darkred",
  [TAJWEED_FAMILY.GOLD]: "test-gold",
  [TAJWEED_FAMILY.GREEN]: "test-green",
  [TAJWEED_FAMILY.LIGHT_BLUE]: "test-lightblue",
  [TAJWEED_FAMILY.ORANGE]: "test-orange",
  [TAJWEED_FAMILY.RED]: "test-red",
  [TAJWEED_FAMILY.SILENT]: "test-silent",
};
const PAGE_456_RULE_COUNT = 388;
const [BODY_ENTRY, FIRST_MARK_ENTRY, , RED_MARK_ENTRY] = PAGE_456_ENTRIES;
const WORDS = Object.entries(PAGE_456_MARK_COUNTS);
const WORD_INDEX = new Map(WORDS.map(([wordKey], index) => [wordKey, index]));
const INPUT = {
  entries: PAGE_456_ENTRIES,
  palette: PALETTE,
  findWord: (wordKey: string) => WORD_INDEX.get(wordKey),
};
const BODY_SELECTOR = Sel.letter(0, 3, LETTER_PART.BODY_AND_DOTS);
const FIRST_MARK_SELECTOR = Sel.letterMark(0, 3, 0);
const RED_MARK_SELECTOR = Sel.letterMark(1, 1, 1);
const EXAMPLE_AYAH = ayahKey({ surah: 38, ayah: 43 });
const ABSENT_PREFIX_AYAH = ayahKey({ surah: 38, ayah: 4 });

describe("tajweedRules", () => {
  it("keeps every selector within the page's word, letter and mark bounds", () => {
    const rules = tajweedRules(INPUT);

    expect(rules).toHaveLength(PAGE_456_RULE_COUNT);
    for (const { selector } of rules) {
      if (selector?.a === undefined || selector.b === undefined || selector.c === undefined) {
        throw new Error("Tajweed selectors require word, letter and part arguments");
      }
      const markCount = WORDS[selector.a]?.[1][selector.b];
      expect(markCount).toBeDefined();
      if (selector.selector === BODY_SELECTOR.selector) {
        expect(selector.c).toBe(LETTER_PART.BODY_AND_DOTS);
      } else {
        expect(selector.selector).toBe(FIRST_MARK_SELECTOR.selector);
        expect(Number.isInteger(selector.c)).toBe(true);
        expect(selector.c).toBeGreaterThanOrEqual(0);
        expect(selector.c).toBeLessThan(markCount ?? 0);
      }
    }
  });

  it("emits every body before any mark and preserves order within each group", () => {
    const rules = tajweedRules({
      ...INPUT,
      entries: [FIRST_MARK_ENTRY, RED_MARK_ENTRY, BODY_ENTRY],
    });

    expect(rules.map(({ selector }) => selector)).toEqual([
      BODY_SELECTOR,
      FIRST_MARK_SELECTOR,
      RED_MARK_SELECTOR,
    ]);

    const pageRules = tajweedRules(INPUT);
    const firstMark = pageRules.findIndex(
      ({ selector }) => selector?.selector === FIRST_MARK_SELECTOR.selector
    );
    expect(firstMark).toBeGreaterThan(0);
    expect(
      pageRules
        .slice(firstMark)
        .every(({ selector }) => selector?.selector === FIRST_MARK_SELECTOR.selector)
    ).toBe(true);
  });

  it("uses the family palette on the layer above the theme", () => {
    expect(tajweedRules({ ...INPUT, entries: [BODY_ENTRY, RED_MARK_ENTRY] })).toMatchObject([
      {
        selector: BODY_SELECTOR,
        color: PALETTE[TAJWEED_FAMILY.LIGHT_BLUE],
        layer: LAYER.THEME + 1,
      },
      {
        selector: RED_MARK_SELECTOR,
        color: PALETTE[TAJWEED_FAMILY.RED],
        layer: LAYER.THEME + 1,
      },
    ]);
  });

  it("skips unknown words and retains the first word at index zero", () => {
    const unknownWord = `${ayahKey({ surah: 114, ayah: 1 })}:1`;
    const [, letter, part, family] = BODY_ENTRY;
    const entries: readonly TajweedEntry[] = [[unknownWord, letter, part, family], BODY_ENTRY];

    expect(tajweedRules({ ...INPUT, entries }).map(({ selector }) => selector)).toEqual([
      BODY_SELECTOR,
    ]);
  });

  it("collapses identical entries even when they are separate tuples", () => {
    const duplicate: TajweedEntry = [...BODY_ENTRY];
    const rules = tajweedRules({ ...INPUT, entries: [BODY_ENTRY, duplicate] });

    expect(rules).toHaveLength(1);
  });

  it("gives every rule on the page a unique id", () => {
    const ids = tajweedRules(INPUT).map(({ id }) => id);

    expect(new Set(ids).size).toBe(PAGE_456_RULE_COUNT);
  });

  it("keeps ids stable across input order and distinguishes families on the same selector", () => {
    const [wordKey, letter, part] = BODY_ENTRY;
    const otherFamily: TajweedEntry = [wordKey, letter, part, TAJWEED_FAMILY.RED];
    const ids = tajweedRules({ ...INPUT, entries: [BODY_ENTRY, otherFamily] }).map(({ id }) => id);
    const reversedIds = tajweedRules({ ...INPUT, entries: [otherFamily, BODY_ENTRY] }).map(
      ({ id }) => id
    );

    expect(new Set(ids).size).toBe(2);
    expect(reversedIds).toEqual([ids[1], ids[0]]);
  });
});

describe("ayahTajweedFamilies", () => {
  it("lists each family in ayah 38:43 in first occurrence order", () => {
    expect(ayahTajweedFamilies(PAGE_456_ENTRIES, EXAMPLE_AYAH)).toEqual([
      TAJWEED_FAMILY.LIGHT_BLUE,
      TAJWEED_FAMILY.RED,
      TAJWEED_FAMILY.GOLD,
      TAJWEED_FAMILY.GREEN,
      TAJWEED_FAMILY.SILENT,
      TAJWEED_FAMILY.BLUE,
      TAJWEED_FAMILY.ORANGE,
    ]);
  });

  it("returns no families for an absent ayah with a shared numeric prefix", () => {
    expect(ayahTajweedFamilies(PAGE_456_ENTRIES, ABSENT_PREFIX_AYAH)).toEqual([]);
  });
});
