/** How many times each ayah of a repeated passage plays before the next. */
export const REPEAT_EACH = { ONCE: 1, TWICE: 2, THREE: 3, FIVE: 5 } as const;
export type RepeatEach = (typeof REPEAT_EACH)[keyof typeof REPEAT_EACH];

/** How many times the whole passage plays, or on until the listener stops. */
export const REPEAT_PASSAGE = { ONCE: 1, THREE: 3, TEN: 10, UNTIL_STOP: "untilStop" } as const;
export type RepeatPassage = (typeof REPEAT_PASSAGE)[keyof typeof REPEAT_PASSAGE];

/** The choices in the order the Repeat panel offers them. */
export const REPEAT_EACH_OPTIONS = Object.values(REPEAT_EACH);
export const REPEAT_PASSAGE_OPTIONS = Object.values(REPEAT_PASSAGE);

/** The most tracks a Repeat lists round by round; past it, one round loops. */
export const REPEAT_LISTED_TRACKS_MAX = 100;

/** What a change of reciter did to the Repeat that played. */
export const REPEAT_CARRY = {
  NONE: "none",
  KEPT: "kept",
  FAILED: "failed",
  DROPPED: "dropped",
} as const;
export type RepeatCarry = (typeof REPEAT_CARRY)[keyof typeof REPEAT_CARRY];
