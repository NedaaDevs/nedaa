/** How large Focus draws its words, by the room they have. */
export const ATHKAR_TIER = { PHONE: "phone", MID: "mid", BIG: "big" } as const;
export type AthkarTier = (typeof ATHKAR_TIER)[keyof typeof ATHKAR_TIER];

/** Focus on a window with room for a large count, in points and shares. */
export const ATHKAR_LARGE = {
  /** The widest column: the count under the dhikr, or beside it. */
  column: { stacked: 860, beside: 1280 },
  /** The dhikr's share of the column when the count stands beside it. */
  words: 0.54,
  /** The count's ring: its share of the window's height, and its limits. */
  ring: { stacked: 0.235, beside: 0.355, least: 196, most: 360 },
  /** The ring on a phone; every look's count scales from it. */
  phoneRing: 196,
  /** The room under a count that stands below the dhikr, as a share of the height. */
  under: 0.17,
  /** Between a dhikr and the count below it. */
  gap: 48,
  /** The least room for the largest words; the width grows with the text. */
  big: { leastWidth: 560, leastHeight: 1000 },
} as const;

/** A dhikr at the size a phone draws it. */
const PHONE_TEXT = { size: "heading", translation: "sm" } as const;
const MID_TEXT = [
  { size: "display", translation: "lg" },
  { size: "heading", translation: "lg" },
  PHONE_TEXT,
] as const;

/** The sizes of what Focus writes. A dhikr takes the first text it fits. */
export const FOCUS_SIZES = {
  [ATHKAR_TIER.PHONE]: { text: [PHONE_TEXT], label: "label", note: "md" },
  [ATHKAR_TIER.MID]: { text: MID_TEXT, label: "xl", note: "lg" },
  [ATHKAR_TIER.BIG]: {
    text: [{ size: "displayMd", translation: "2xl" }, ...MID_TEXT],
    label: "2xl",
    note: "2xl",
  },
} as const;
export type FocusSizes = (typeof FOCUS_SIZES)[AthkarTier];
