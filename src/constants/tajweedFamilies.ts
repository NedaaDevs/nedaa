import { PageTone } from "@/enums/quranReader";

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

// One coloured piece of a page: word key, letter in the word, part, family.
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

// The printed hues, darkened on light paper and lifted on Night to 4.5:1.
export const TAJWEED_INKS: Record<PageTone, TajweedPalette> = {
  [PageTone.NEDAA]: {
    [TAJWEED_FAMILY.BLUE]: "#3F48E6",
    [TAJWEED_FAMILY.DARK_RED]: "#B50000",
    [TAJWEED_FAMILY.GOLD]: "#976900",
    [TAJWEED_FAMILY.GREEN]: "#008300",
    [TAJWEED_FAMILY.LIGHT_BLUE]: "#0075C3",
    [TAJWEED_FAMILY.ORANGE]: "#C74700",
    [TAJWEED_FAMILY.RED]: "#E50000",
    [TAJWEED_FAMILY.SILENT]: "#767168",
  },
  [PageTone.WHITE]: {
    [TAJWEED_FAMILY.BLUE]: "#3F48E6",
    [TAJWEED_FAMILY.DARK_RED]: "#B50000",
    [TAJWEED_FAMILY.GOLD]: "#9C6E00",
    [TAJWEED_FAMILY.GREEN]: "#008A00",
    [TAJWEED_FAMILY.LIGHT_BLUE]: "#0079C6",
    [TAJWEED_FAMILY.ORANGE]: "#CD4D00",
    [TAJWEED_FAMILY.RED]: "#EC0000",
    [TAJWEED_FAMILY.SILENT]: "#7B766D",
  },
  [PageTone.SEPIA]: {
    [TAJWEED_FAMILY.BLUE]: "#3F48E6",
    [TAJWEED_FAMILY.DARK_RED]: "#B50000",
    [TAJWEED_FAMILY.GOLD]: "#916300",
    [TAJWEED_FAMILY.GREEN]: "#008000",
    [TAJWEED_FAMILY.LIGHT_BLUE]: "#006FBC",
    [TAJWEED_FAMILY.ORANGE]: "#C24300",
    [TAJWEED_FAMILY.RED]: "#DD0000",
    [TAJWEED_FAMILY.SILENT]: "#726D64",
  },
};

export const TAJWEED_NIGHT_INKS: TajweedPalette = {
  [TAJWEED_FAMILY.BLUE]: "#8C93FF",
  [TAJWEED_FAMILY.DARK_RED]: "#F0505A",
  [TAJWEED_FAMILY.GOLD]: "#E6C24A",
  [TAJWEED_FAMILY.GREEN]: "#5BD16A",
  [TAJWEED_FAMILY.LIGHT_BLUE]: "#6CC8FF",
  [TAJWEED_FAMILY.ORANGE]: "#FFA24D",
  [TAJWEED_FAMILY.RED]: "#FF8A7A",
  [TAJWEED_FAMILY.SILENT]: "#9A947E",
};
