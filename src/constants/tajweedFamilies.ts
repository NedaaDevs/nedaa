import { EnginePaper } from "@/enums/quranReader";

export const TAJWEED_FAMILY = {
  BLUE: "blue",
  DARK_RED: "darkred",
  GOLD: "gold",
  GREEN: "green",
  LIGHT_BLUE: "lightblue",
  ORANGE: "orange",
  RED: "red",
  SILENT: "silent",
} as const;

export type TajweedFamily = (typeof TAJWEED_FAMILY)[keyof typeof TAJWEED_FAMILY];

export type TajweedPalette = Record<TajweedFamily, string>;

// An entry's part: the letter's body and dots, or the index of one mark.
export const TAJWEED_BODY_PART = "b";

// One coloured part of a letter: word key, letter in the word, part, family.
export type TajweedEntry = readonly [
  wordKey: string,
  letter: number,
  part: typeof TAJWEED_BODY_PART | number,
  family: TajweedFamily,
];

const FAMILIES: ReadonlySet<unknown> = new Set(Object.values(TAJWEED_FAMILY));
const isFamily = (v: unknown): v is TajweedFamily => FAMILIES.has(v);
const isIndex = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const WORD_KEY = /^\d{1,3}:\d{1,3}:\d{1,3}$/;

const isEntry = (v: unknown): v is TajweedEntry =>
  Array.isArray(v) &&
  v.length === 4 &&
  typeof v[0] === "string" &&
  WORD_KEY.test(v[0]) &&
  isIndex(v[1]) &&
  (v[2] === TAJWEED_BODY_PART || isIndex(v[2])) &&
  isFamily(v[3]);

// A page's entries file, or null when any entry is malformed.
export const parseTajweedEntries = (raw: unknown): TajweedEntry[] | null =>
  Array.isArray(raw) && raw.every(isEntry) ? raw : null;

// The V4 font palette slot of each family; the rule list names rules by slot.
export const TAJWEED_FAMILY_SLOT: Record<TajweedFamily, number> = {
  [TAJWEED_FAMILY.SILENT]: 1,
  [TAJWEED_FAMILY.DARK_RED]: 3,
  [TAJWEED_FAMILY.ORANGE]: 4,
  [TAJWEED_FAMILY.GOLD]: 5,
  [TAJWEED_FAMILY.GREEN]: 6,
  [TAJWEED_FAMILY.BLUE]: 7,
  [TAJWEED_FAMILY.LIGHT_BLUE]: 8,
  [TAJWEED_FAMILY.RED]: 9,
};

// The design's inks, kept where they reach 4.5:1 on their paper and moved in
// lightness only, same hue and chroma, where they fell short.
export const TAJWEED_INKS: Record<EnginePaper, TajweedPalette> = {
  [EnginePaper.NEDAA]: {
    [TAJWEED_FAMILY.BLUE]: "#3A40C9",
    [TAJWEED_FAMILY.DARK_RED]: "#B50000",
    [TAJWEED_FAMILY.GOLD]: "#906B00",
    [TAJWEED_FAMILY.GREEN]: "#008409",
    [TAJWEED_FAMILY.LIGHT_BLUE]: "#0076BD",
    [TAJWEED_FAMILY.ORANGE]: "#B75600",
    [TAJWEED_FAMILY.RED]: "#DB271F",
    [TAJWEED_FAMILY.SILENT]: "#767168",
  },
  [EnginePaper.WHITE]: {
    [TAJWEED_FAMILY.BLUE]: "#3A40C9",
    [TAJWEED_FAMILY.DARK_RED]: "#B50000",
    [TAJWEED_FAMILY.GOLD]: "#967000",
    [TAJWEED_FAMILY.GREEN]: "#008A15",
    [TAJWEED_FAMILY.LIGHT_BLUE]: "#007BC5",
    [TAJWEED_FAMILY.ORANGE]: "#BE5A00",
    [TAJWEED_FAMILY.RED]: "#DE2A22",
    [TAJWEED_FAMILY.SILENT]: "#7B766C",
  },
  [EnginePaper.SEPIA]: {
    [TAJWEED_FAMILY.BLUE]: "#3A40C9",
    [TAJWEED_FAMILY.DARK_RED]: "#B50000",
    [TAJWEED_FAMILY.GOLD]: "#8C6800",
    [TAJWEED_FAMILY.GREEN]: "#008008",
    [TAJWEED_FAMILY.LIGHT_BLUE]: "#0072B7",
    [TAJWEED_FAMILY.ORANGE]: "#B05200",
    [TAJWEED_FAMILY.RED]: "#D61F1A",
    [TAJWEED_FAMILY.SILENT]: "#716D64",
  },
  [EnginePaper.NIGHT]: {
    [TAJWEED_FAMILY.BLUE]: "#8C93FF",
    [TAJWEED_FAMILY.DARK_RED]: "#E6645B",
    [TAJWEED_FAMILY.GOLD]: "#E6C24A",
    [TAJWEED_FAMILY.GREEN]: "#5BD16A",
    [TAJWEED_FAMILY.LIGHT_BLUE]: "#6CC8FF",
    [TAJWEED_FAMILY.ORANGE]: "#FFA24D",
    [TAJWEED_FAMILY.RED]: "#FF8A7A",
    [TAJWEED_FAMILY.SILENT]: "#9A947E",
  },
};
