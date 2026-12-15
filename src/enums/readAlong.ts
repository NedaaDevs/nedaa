/** What a position means for the ayah's word highlight. */
export const READ_ALONG_STEP = {
  // The recitation's timings are still loading.
  LOADING: "loading",
  // The timings are loaded and hold no words for this ayah.
  VERSE: "verse",
  // The lit word stays lit; `reason` says why.
  HOLD: "hold",
  // A new word is recited.
  WORD: "word",
} as const;
export type ReadAlongStep = (typeof READ_ALONG_STEP)[keyof typeof READ_ALONG_STEP];

/** Why the lit word stays lit. */
export const READ_ALONG_HOLD = {
  BEFORE_FIRST: "before-first",
  LEAD_IN: "lead-in",
  JITTER: "jitter",
  TAIL: "tail",
  NO_WORD: "no-word",
  SAME: "same",
} as const;
export type ReadAlongHold = (typeof READ_ALONG_HOLD)[keyof typeof READ_ALONG_HOLD];
