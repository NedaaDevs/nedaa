import {
  onboardingColumn,
  upgradeColumn,
  walkFor,
  type ColumnInput,
  type WalkInput,
} from "@/components/onboarding/column";
import { ONBOARDING_PATH, type OnboardingPath } from "@/constants/Onboarding";

/** A first run on a fresh device: nothing granted, nothing stored. */
export const FIRST_RUN: ColumnInput = {
  languageRequested: false,
  hasCity: false,
  hadCity: false,
  choseAutomaticLocation: false,
  locationPermissionGranted: false,
  todayStored: false,
  fetchStarted: false,
  notificationsGranted: false,
  notificationsUndetermined: true,
  alarmsSupported: false,
  alarmsOffered: false,
  fajrAlarmOn: false,
  fridayAlarmOn: false,
};

/** A 2.x user with a city, the day stored, and notifications answered. */
export const UPGRADER: ColumnInput = {
  ...FIRST_RUN,
  hasCity: true,
  hadCity: true,
  todayStored: true,
  notificationsGranted: true,
  notificationsUndetermined: false,
  alarmsSupported: true,
  alarmsOffered: true,
};

/** The column for a first run with `patch` applied. */
export const columnFor = (patch: Partial<ColumnInput> = {}) =>
  onboardingColumn({ ...FIRST_RUN, ...patch });

/** The upgrade path's column for `UPGRADER` with `patch` applied. */
export const upgradeColumnFor = (patch: Partial<ColumnInput> = {}) =>
  upgradeColumn({ ...UPGRADER, ...patch });

/** The person each walk is for, before a patch. */
const WALKER: Record<OnboardingPath, ColumnInput> = {
  [ONBOARDING_PATH.FIRST_RUN]: FIRST_RUN,
  [ONBOARDING_PATH.UPGRADE]: UPGRADER,
};

/** The column of the walk this build opens, for its person with `patch` applied. */
export const walkColumnFor = (path: OnboardingPath, patch: Partial<WalkInput> = {}) =>
  walkFor(path).column({ ...WALKER[path], offersReader: false, ...patch });
