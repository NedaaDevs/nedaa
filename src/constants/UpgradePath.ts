/** Where a 2.x user stands on the walk through the V3 choices. */
export const UPGRADE_PATH_STATE = {
  PENDING: "pending",
  LATER: "later",
  RESUMED: "resumed",
  DONE: "done",
} as const;

export type UpgradePathState = (typeof UPGRADE_PATH_STATE)[keyof typeof UPGRADE_PATH_STATE];

/**
 * The saved state as this build reads it: done stays done, and any other
 * opens the path, which has no Later.
 */
export const readUpgradePathState = (saved: unknown): UpgradePathState =>
  saved === UPGRADE_PATH_STATE.DONE ? UPGRADE_PATH_STATE.DONE : UPGRADE_PATH_STATE.PENDING;
