import type { ScreenshotLocale, ScreenshotScreenKey } from "@/constants/Screenshot";

/** testIDs the Maestro flows in .maestro/ci match by exact string. */
export const E2E_ID = {
  ONBOARDING_GET_STARTED: "onboarding-get-started",
  ALARM_ENABLE_SWITCH: "alarm-enable-switch",
  /** The alarm guide's Skip; it opens by itself on a fresh install. */
  ALARM_GUIDE_SKIP: "alarm-guide-skip",
  /** The alarm city page's button to the location settings. */
  ALARM_CHOOSE_CITY: "alarm-choose-city",
  /** The city picker's way in on Settings › Location and the fetch error. */
  LOCATION_CHOOSE_CITY: "location-choose-city",
  CITY_SEARCH_INPUT: "city-search-input",
  /** Every row of the city results; a flow taps the first. */
  CITY_RESULT: "city-result",
  /** The look chooser's button that keeps the look tried on. */
  ATHKAR_LOOK_USE: "athkar-look-use",
  SCREENSHOT_READY: "screenshot-ready",
  SCREENSHOT_FRAME: "screenshot-frame",
  /** The crash report sheet; Android capture saves no still while it shows. */
  CRASH_REPORT_PROMPT: "crash-report-prompt",
} as const;

/** Shown once a screenshot deep link's screen has settled. */
export const screenshotReadyId = (screen: ScreenshotScreenKey, locale: ScreenshotLocale) =>
  `shot-ready-${screen}-${locale}`;

/** Shown once the capture with this token is announced ready. */
export const screenshotTokenReadyId = (token: string) => `shot-ready-${token}`;

/** Delays the alarm-debug screen offers for a test alarm. */
export const ALARM_DEBUG_TEST_SECONDS = [10, 30, 60, 180] as const;

export type AlarmDebugTestSeconds = (typeof ALARM_DEBUG_TEST_SECONDS)[number];

/** The alarm-debug button that schedules a test alarm `seconds` from now. */
export const alarmDebugScheduleId = (seconds: AlarmDebugTestSeconds) =>
  `alarm-debug-schedule-${seconds}s`;
