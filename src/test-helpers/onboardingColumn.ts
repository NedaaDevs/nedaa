import { walkFor, type ColumnInput, type WalkInput } from "@/components/onboarding/column";
import { ONBOARDING_PATH, type OnboardingPath } from "@/constants/Onboarding";

/** A first run on a fresh device: nothing granted, nothing stored. */
export const FIRST_RUN: ColumnInput = {
  languageRequested: false,
  hadCity: false,
  notificationsGranted: false,
  notificationsUndetermined: true,
  alarmsSupported: false,
};

/** A 2.x user with a city and notifications answered. */
export const UPGRADER: ColumnInput = {
  ...FIRST_RUN,
  hadCity: true,
  notificationsGranted: true,
  notificationsUndetermined: false,
  alarmsSupported: true,
};

/** The person each walk is for, before a patch. */
const WALKER: Record<OnboardingPath, ColumnInput> = {
  [ONBOARDING_PATH.FIRST_RUN]: FIRST_RUN,
  [ONBOARDING_PATH.UPGRADE]: UPGRADER,
};

/** The column of a walk, for its person with `patch` applied. */
export const walkColumnFor = (path: OnboardingPath, patch: Partial<WalkInput> = {}) =>
  walkFor(path).column({ ...WALKER[path], offersReader: false, ...patch });
