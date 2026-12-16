// The longer flow's columns written out apart from the app's own orders and
// rules, so a change to either shows against this copy.
import type { ColumnInput } from "@/components/onboarding/column";
import type { OnboardingStepId } from "@/constants/Onboarding";

const FIRST_RUN_ORDER = [
  "welcome",
  "language",
  "numerals",
  "appearance",
  "textSize",
  "location",
  "locationPermission",
  "fetch",
  "calculation",
  "notifications",
  "fajrAlarm",
  "fridayAlarm",
  "complete",
] as const satisfies readonly OnboardingStepId[];

const UPGRADE_ORDER = [
  "upgradeWelcome",
  "appearance",
  "textSize",
  "numerals",
  "location",
  "locationPermission",
  "fetch",
  "calculation",
  "notifications",
  "upgradeComplete",
] as const satisfies readonly OnboardingStepId[];

const isLocated = (input: ColumnInput) =>
  input.hasCity || (input.choseAutomaticLocation && input.locationPermissionGranted);

const asksLocationPermission = (input: ColumnInput) =>
  !input.hasCity && input.choseAutomaticLocation && !input.locationPermissionGranted;

const showsFetch = (input: ColumnInput) =>
  isLocated(input) && (!input.todayStored || input.fetchStarted);

/** The longer first run's steps, in order. */
export const longerFirstRun = (input: ColumnInput): OnboardingStepId[] => {
  const shows: Record<(typeof FIRST_RUN_ORDER)[number], boolean> = {
    welcome: true,
    language: input.languageRequested,
    numerals: true,
    appearance: true,
    textSize: true,
    location: !input.hasCity,
    locationPermission: asksLocationPermission(input),
    fetch: showsFetch(input),
    calculation: input.todayStored,
    notifications: !input.notificationsGranted,
    fajrAlarm: input.alarmsOffered && !input.fajrAlarmOn,
    fridayAlarm: input.alarmsOffered && !input.fridayAlarmOn,
    complete: true,
  };
  return FIRST_RUN_ORDER.filter((id) => shows[id]);
};

/** The longer upgrade path's steps, in order. */
export const longerUpgrade = (input: ColumnInput): OnboardingStepId[] => {
  const asksPlace = !input.hadCity;
  const shows: Record<(typeof UPGRADE_ORDER)[number], boolean> = {
    upgradeWelcome: true,
    appearance: true,
    textSize: true,
    numerals: true,
    location: !input.hasCity,
    locationPermission: asksLocationPermission(input),
    fetch: asksPlace && showsFetch(input),
    calculation: asksPlace && input.todayStored,
    notifications: input.notificationsUndetermined,
    upgradeComplete: true,
  };
  return UPGRADE_ORDER.filter((id) => shows[id]);
};
