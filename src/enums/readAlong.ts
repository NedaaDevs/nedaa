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
  // A walked word keeps its frames before the next one lights.
  WALK_STEP: "walk-step",
} as const;
export type ReadAlongHold = (typeof READ_ALONG_HOLD)[keyof typeof READ_ALONG_HOLD];

/** What a track does with the words the audio crossed between two looks. */
export const READ_ALONG_CROSSED = {
  // The word at the position lights; the crossed ones stay unlit.
  SKIP: "skip",
  // Each crossed word lights in order, a few frames apart.
  WALK: "walk",
} as const;
export type ReadAlongCrossed = (typeof READ_ALONG_CROSSED)[keyof typeof READ_ALONG_CROSSED];
