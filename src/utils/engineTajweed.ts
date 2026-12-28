import { LAYER, LETTER_PART, Sel, type Selector, type StyleRule } from "@quran.ws/qvp-react-native";

import {
  TAJWEED_BODY_PART,
  TAJWEED_FAMILY_SLOT,
  TAJWEED_INKS,
  type TajweedEntry,
  type TajweedFamily,
  type TajweedPalette,
} from "@/constants/tajweedFamilies";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { EnginePaper, EngineScheme, type PageTone } from "@/enums/quranReader";
import { legacyThemeFor, type EngineLook } from "@/utils/engineTheme";
import type { PageWords } from "@/utils/enginePageWords";

// An entry placed on a word of the loaded page; its colour waits for a palette.
export type PlacedTajweed = { id: string; selector: Selector; family: TajweedFamily };

const TAJWEED_RULE_ID_PREFIX = "tajweed:";

// A page's entries on its words, each once, bodies before marks. Entries on
// a word the page lacks are skipped.
export const placeTajweed = (
  entries: readonly TajweedEntry[],
  findWord: (wordKey: string) => number | undefined
): PlacedTajweed[] => {
  const bodies: PlacedTajweed[] = [];
  const marks: PlacedTajweed[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    const [wordKey, letter, part, family] = entry;
    const id = TAJWEED_RULE_ID_PREFIX + JSON.stringify(entry);
    if (seen.has(id)) continue;

    const word = findWord(wordKey);
    if (word === undefined) continue;

    const isBody = part === TAJWEED_BODY_PART;
    const selector = isBody
      ? Sel.letter(word, letter, LETTER_PART.BODY_AND_DOTS)
      : Sel.letterMark(word, letter, part);
    (isBody ? bodies : marks).push({ id, selector, family });
    seen.add(id);
  }

  // Marks follow bodies so a mark rule can override the colour of a shared dot.
  return [...bodies, ...marks];
};

// The placed entries as style rules in one palette, a layer above the theme.
export const tajweedStyles = (
  placed: readonly PlacedTajweed[],
  palette: TajweedPalette
): StyleRule[] =>
  placed.map(({ id, selector, family }) => ({
    id,
    selector,
    color: palette[family],
    layer: LAYER.THEME + 1,
  }));

// The paper each scheme draws on: the page colour by day, Night by night.
const PAPER_BY_SCHEME: Record<EngineScheme, (tone: PageTone) => EnginePaper> = {
  [EngineScheme.LIGHT]: (tone) => tone,
  [EngineScheme.DARK]: () => EnginePaper.NIGHT,
};

// The paper a page colour draws on in a scheme.
export const enginePaperFor = ({ tone, scheme }: EngineLook): EnginePaper =>
  PAPER_BY_SCHEME[scheme](tone);

// The rule colours for a page colour; Night has one set for every tone.
export const tajweedPaletteFor = (look: EngineLook): TajweedPalette =>
  TAJWEED_INKS[enginePaperFor(look)];

// The similar-verse dot's ink: the body ink, which no rule takes, while the
// page draws tajweed colours; the reader theme's marker ink otherwise.
export const similarMarkInkFor = (look: EngineLook, bodyInk: string, drawn: boolean): string =>
  drawn ? bodyInk : QURAN_THEME_COLORS[legacyThemeFor(look)].markerColor;

// A rule of an ayah as the rule list takes it: V4 palette slot, colour and the
// ayah's words it applies to.
export type TajweedSwatch = { index: number; hex: string; words: string[] };

const wordNumber = (wordKey: string): number => Number(wordKey.slice(wordKey.lastIndexOf(":") + 1));

// The words at these keys in reading order, each spelling once; none when any
// is unknown, so the list is never a part passed off as the whole.
const wordsAt = (wordKeys: ReadonlySet<string>, pageWords: PageWords): string[] => {
  const words = new Set<string>();
  for (const key of [...wordKeys].sort((a, b) => wordNumber(a) - wordNumber(b))) {
    const word = pageWords.get(key);
    if (!word) return [];
    words.add(word);
  }
  return [...words];
};

// An ayah's rules for the rule list: each family once, in reading order.
export const ayahTajweedSwatches = (
  entries: readonly TajweedEntry[],
  ayahKey: string,
  palette: TajweedPalette,
  pageWords: PageWords
): TajweedSwatch[] => {
  const wordKeyPrefix = `${ayahKey}:`;
  const families = new Map<TajweedFamily, Set<string>>();
  for (const [wordKey, , , family] of entries) {
    if (!wordKey.startsWith(wordKeyPrefix)) continue;
    families.set(family, (families.get(family) ?? new Set()).add(wordKey));
  }
  return [...families].map(([family, wordKeys]) => ({
    index: TAJWEED_FAMILY_SLOT[family],
    hex: palette[family],
    words: wordsAt(wordKeys, pageWords),
  }));
};
