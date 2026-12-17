/** Which way a fold runs: VERTICAL leaves a left and a right, HORIZONTAL a top and a bottom. */
export const FOLD_AXIS = { VERTICAL: "vertical", HORIZONTAL: "horizontal" } as const;

export type FoldAxis = (typeof FOLD_AXIS)[keyof typeof FOLD_AXIS];

/**
 * NONE: no fold is reported in the window. A seamless fold lying flat reads as NONE,
 * since the platforms do not report where it is. HALF_OPEN waits for a source of the posture.
 */
export const FOLD_STATE = { NONE: "none", FLAT: "flat", HALF_OPEN: "halfOpen" } as const;

export type FoldState = (typeof FOLD_STATE)[keyof typeof FOLD_STATE];

/** react-native-reserved-regions' region kinds: a division is a fold, an occlusion a camera or cut-out. */
export const REGION_KIND = { DIVISION: "division", OCCLUSION: "occlusion" } as const;
