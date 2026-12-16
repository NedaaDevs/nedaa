import { FOUR_STEP_ONBOARDING } from "@/constants/Onboarding";
import { WhatsNewId } from "@/constants/WhatsNew";

/** Where a 2.x user stands on the walk through the V3 choices. */
export const UPGRADE_PATH_STATE = {
  PENDING: "pending",
  LATER: "later",
  RESUMED: "resumed",
  DONE: "done",
} as const;

export type UpgradePathState = (typeof UPGRADE_PATH_STATE)[keyof typeof UPGRADE_PATH_STATE];

const UPGRADE_PATH_STATES: readonly UpgradePathState[] = Object.values(UPGRADE_PATH_STATE);

/** Whether a saved value names a state this build knows. */
const isUpgradePathState = (value: unknown): value is UpgradePathState =>
  UPGRADE_PATH_STATES.some((state) => state === value);

/**
 * The saved state as this build reads it; a missing or unknown one opens the
 * path. The two-page path has no Later, so whoever is not done sees it.
 */
export const readUpgradePathState = (saved: unknown): UpgradePathState => {
  const state = isUpgradePathState(saved) ? saved : UPGRADE_PATH_STATE.PENDING;
  return FOUR_STEP_ONBOARDING && state !== UPGRADE_PATH_STATE.DONE
    ? UPGRADE_PATH_STATE.PENDING
    : state;
};

/** What's New entries the path covers; showing the path marks them seen. */
export const UPGRADE_PATH_WHATS_NEW_IDS: readonly WhatsNewId[] = [WhatsNewId.TEXT_SIZE];

/** The entries this build's path covers; the two-page path has none of them. */
export const coveredWhatsNewIds = (): readonly WhatsNewId[] =>
  FOUR_STEP_ONBOARDING ? [] : UPGRADE_PATH_WHATS_NEW_IDS;
