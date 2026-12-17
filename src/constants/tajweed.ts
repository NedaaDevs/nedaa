// The Reference-Guide tajweed entries the V4 palette names.
export const TAJWEED_GUIDE_ID = {
  GHUNNAH: "tajweed.ghunnah",
  MADD_NECESSARY: "tajweed.madda_necessary",
  MADD_NORMAL: "tajweed.madda_normal",
  MADD_OBLIGATORY: "tajweed.madda_obligatory",
  MADD_PERMISSIBLE: "tajweed.madda_permissible",
  QALQALAH: "tajweed.qalqalah",
  SILENT: "tajweed.silent",
  TAFKHIM: "tajweed.tafkhim",
} as const;

export type TajweedGuideId = (typeof TAJWEED_GUIDE_ID)[keyof typeof TAJWEED_GUIDE_ID];

// V4 font palette slot → guide entry; slots follow the Dar al-Maarifa legend.
// Slots 10-12 never render in the 15-line Hafs text, so they stay unmapped.
export const TAJWEED_RULE_BY_INDEX: Record<number, TajweedGuideId> = {
  1: TAJWEED_GUIDE_ID.SILENT, // greys: hamzat wasl, silent letters
  2: TAJWEED_GUIDE_ID.SILENT,
  3: TAJWEED_GUIDE_ID.MADD_NECESSARY, // dark red: lazim, 6 counts
  4: TAJWEED_GUIDE_ID.MADD_PERMISSIBLE, // orange: 'arid, 2, 4 or 6 counts
  5: TAJWEED_GUIDE_ID.MADD_NORMAL, // gold: natural, 2 counts
  6: TAJWEED_GUIDE_ID.GHUNNAH, // green: ghunnah and ikhfa
  7: TAJWEED_GUIDE_ID.TAFKHIM, // blue: every heavy letter
  8: TAJWEED_GUIDE_ID.QALQALAH, // light blue
  9: TAJWEED_GUIDE_ID.MADD_OBLIGATORY, // red: muttasil/munfasil, 4 or 5
  15: TAJWEED_GUIDE_ID.SILENT,
};
