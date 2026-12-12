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

/** The rites walked in seven counted laps. */
export const UMRAH_COUNTED_RITE = {
  TAWAF: UMRAH_STAGE.TAWAF,
  SAI: UMRAH_STAGE.SAI,
} as const;

export type CountedRite = (typeof UMRAH_COUNTED_RITE)[keyof typeof UMRAH_COUNTED_RITE];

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

/** What a step draws beyond its text and dua. */
export const UMRAH_STEP_CONTENT = {
  /** The miqat chosen in Prepare, or a way to find it. */
  MIQAT: "miqat",
  /** The Ihram garments for the guide's audience. */
  GARMENTS: "garments",
  /** A reminder that any dua may be made. */
  OPEN_DUA: "openDua",
  /** The Kaaba from above, with where a round starts and ends. */
  KAABA_PLAN: "kaabaPlan",
  /** The Mas'a from Safa to Marwa. */
  MASA: "masa",
  /** How much hair to cut, for the guide's audience. */
  HAIR: "hair",
} as const;

export type UmrahStepContent = (typeof UMRAH_STEP_CONTENT)[keyof typeof UMRAH_STEP_CONTENT];

/** A drawing set beside a ruling for men. */
export const UMRAH_NOTE_DRAWING = {
  /** The rida under the right arm, the right shoulder bare. */
  IDTIBA: "idtiba",
} as const;

export type UmrahNoteDrawing = (typeof UMRAH_NOTE_DRAWING)[keyof typeof UMRAH_NOTE_DRAWING];

/** Which way a Sa'i lap runs. */
export const SAI_DIRECTION = {
  SAFA_TO_MARWA: "safaToMarwa",
  MARWA_TO_SAFA: "marwaToSafa",
} as const;

export type SaiDirection = (typeof SAI_DIRECTION)[keyof typeof SAI_DIRECTION];

/** A line of a finished Umrah's time table: a rite, or the rest between two. */
export const UMRAH_TABLE_ROW = {
  RITE: "rite",
  REST: "rest",
} as const;

export type UmrahTableRow = (typeof UMRAH_TABLE_ROW)[keyof typeof UMRAH_TABLE_ROW];

/** The two times of a rite a correction can move. */
export const UMRAH_TIME_EDGE = {
  START: "start",
  END: "end",
} as const;

export type UmrahTimeEdge = (typeof UMRAH_TIME_EDGE)[keyof typeof UMRAH_TIME_EDGE];

/** Where a finished Umrah's save stands on the finish screen. */
export const UMRAH_SAVE_STATE = {
  SAVING: "saving",
  SAVED: "saved",
  FAILED: "failed",
} as const;

export type UmrahSaveState = (typeof UMRAH_SAVE_STATE)[keyof typeof UMRAH_SAVE_STATE];

/** The miqats, in the order the finder lists them; ids are stored. */
export const MIQAT_ID = {
  DHUL_HULAYFAH: "dhul-hulayfah",
  JUHFAH: "juhfah",
  YALAMLAM: "yalamlam",
  QARN_AL_MANAZIL: "qarn-al-manazil",
  DHAT_IRQ: "dhat-irq",
  TANIM: "tanim",
} as const;

export type MiqatId = (typeof MIQAT_ID)[keyof typeof MIQAT_ID];

/** The pre-travel checklist, in the order it is shown; ids are stored ticks. */
export const PRE_CHECKLIST_ID = {
  ID_DOCUMENTS: "id-documents",
  NUSUK_PERMIT: "nusuk-permit",
  MEDICATIONS: "medications",
  EMERGENCY_MEDS: "emergency-meds",
  COMFORTABLE_SHOES: "comfortable-shoes",
  WATER_BOTTLE: "water-bottle",
  PHONE_CHARGED: "phone-charged",
  REST_WELL: "rest-well",
} as const;

export type PreChecklistId = (typeof PRE_CHECKLIST_ID)[keyof typeof PRE_CHECKLIST_ID];
