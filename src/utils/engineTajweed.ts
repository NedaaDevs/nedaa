import { LAYER, LETTER_PART, Sel, type StyleRule } from "@quran.ws/qvp-react-native";

import {
  TAJWEED_FAMILY_SLOT,
  TAJWEED_BODY_PART,
  TAJWEED_INKS,
  TAJWEED_NIGHT_INKS,
  type TajweedEntry,
  type TajweedFamily,
  type TajweedPalette,
} from "@/constants/tajweedFamilies";
import { EngineScheme } from "@/enums/quranReader";
import type { EngineLook } from "@/utils/engineTheme";

type TajweedRuleInput = {
  entries: readonly TajweedEntry[];
  palette: TajweedPalette;
  findWord: (wordKey: string) => number | undefined;
};

const TAJWEED_RULE_ID_PREFIX = "tajweed:";

export const tajweedRules = ({ entries, palette, findWord }: TajweedRuleInput): StyleRule[] => {
  const bodyRules: StyleRule[] = [];
  const markRules: StyleRule[] = [];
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
    const rules = isBody ? bodyRules : markRules;
    rules.push({ id, selector, color: palette[family], layer: LAYER.THEME + 1 });
    seen.add(id);
  }

  // Marks follow bodies so a mark rule can override the colour of a shared dot.
  return [...bodyRules, ...markRules];
};

export const ayahTajweedFamilies = (
  entries: readonly TajweedEntry[],
  ayahKey: string
): TajweedFamily[] => {
  const wordKeyPrefix = `${ayahKey}:`;
  const families = new Set<TajweedFamily>();

  for (const [wordKey, , , family] of entries) {
    if (wordKey.startsWith(wordKeyPrefix)) families.add(family);
  }

  return [...families];
};

// The rule colours for a page colour; Night has one set for every tone.
export const tajweedPaletteFor = ({ tone, scheme }: EngineLook): TajweedPalette =>
  scheme === EngineScheme.DARK ? TAJWEED_NIGHT_INKS : TAJWEED_INKS[tone];

export type TajweedSwatch = { index: number; hex: string };

// An ayah's rules for the rule list: each family once, in reading order.
export const ayahTajweedSwatches = (
  entries: readonly TajweedEntry[],
  ayahKey: string,
  palette: TajweedPalette
): TajweedSwatch[] =>
  ayahTajweedFamilies(entries, ayahKey).map((family) => ({
    index: TAJWEED_FAMILY_SLOT[family],
    hex: palette[family],
  }));
