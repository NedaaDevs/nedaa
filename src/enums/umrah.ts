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
