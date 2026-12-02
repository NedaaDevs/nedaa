/** The four rites of Umrah, in the order they are performed. */
export const UMRAH_STAGE = {
  IHRAM: "ihram",
  TAWAF: "tawaf",
  SAI: "sai",
  TAHALLUL: "tahallul",
} as const;

export type StageId = (typeof UMRAH_STAGE)[keyof typeof UMRAH_STAGE];

/** The rites the guide times, in order. Ihram is never timed. */
export const UMRAH_TIMED_RITE = {
  TAWAF: UMRAH_STAGE.TAWAF,
  SAI: UMRAH_STAGE.SAI,
  TAHALLUL: UMRAH_STAGE.TAHALLUL,
} as const;

export type TimedRite = (typeof UMRAH_TIMED_RITE)[keyof typeof UMRAH_TIMED_RITE];

/** How a saved Umrah ended: through its last step, or saved before reaching it. */
export const UMRAH_FINISH = {
  COMPLETE: "complete",
  ABSENCE: "absence",
} as const;

export type UmrahFinish = (typeof UMRAH_FINISH)[keyof typeof UMRAH_FINISH];

/** Who the guide is for; a few rulings differ for men and women. */
export const UMRAH_AUDIENCE = {
  MAN: "male",
  WOMAN: "female",
  BOTH: "both",
} as const;

export type Gender = (typeof UMRAH_AUDIENCE)[keyof typeof UMRAH_AUDIENCE];

/** Where the guide's first screen finds the person. */
export const UMRAH_RESUME = {
  NOT_STARTED: "notStarted",
  IN_PROGRESS: "inProgress",
  /** Back after an hour or more since the last step. */
  AWAY: "away",
  /** Back after days; the guide asks how to go on. */
  LONG_ABSENCE: "longAbsence",
} as const;

export type UmrahResume = (typeof UMRAH_RESUME)[keyof typeof UMRAH_RESUME];
