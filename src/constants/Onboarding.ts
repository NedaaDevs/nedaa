/** Every step of every walk; the orders below say which walk has which. */
export const ONBOARDING_STEP = {
  WELCOME: "welcome",
  LANGUAGE: "language",
  CITY: "city",
  TIMES: "times",
  ALERTS: "alerts",
  ALARMS: "alarms",
  WHATS_NEW: "whatsNew",
  READER: "reader",
} as const;

export type OnboardingStepId = (typeof ONBOARDING_STEP)[keyof typeof ONBOARDING_STEP];

/** Every step id. */
const ONBOARDING_STEP_IDS: readonly OnboardingStepId[] = Object.values(ONBOARDING_STEP);

const S = ONBOARDING_STEP;

/** The four-step first run: Welcome and the language list, then the counted steps. */
export const FOUR_STEP_ORDER = [
  S.WELCOME,
  S.LANGUAGE,
  S.CITY,
  S.TIMES,
  S.ALERTS,
  S.ALARMS,
] as const satisfies readonly OnboardingStepId[];

export type FourStepId = (typeof FOUR_STEP_ORDER)[number];

/** The two-page upgrade path, then the steps only a phone that lacks them gets. */
export const TWO_PAGE_UPGRADE_ORDER = [
  S.WHATS_NEW,
  S.READER,
  S.CITY,
  S.TIMES,
  S.ALERTS,
] as const satisfies readonly OnboardingStepId[];

export type TwoPageUpgradeId = (typeof TWO_PAGE_UPGRADE_ORDER)[number];

/** Whether a saved value names a step this build can show. */
export const isOnboardingStepId = (value: unknown): value is OnboardingStepId =>
  ONBOARDING_STEP_IDS.some((step) => step === value);

/**
 * Step ids an earlier 3.0 build saved, each with the step that asks what it
 * asked. A first run saved one of these resumes there.
 */
const RETIRED_STEP: Readonly<Record<string, OnboardingStepId>> = {
  numerals: S.CITY,
  appearance: S.CITY,
  textSize: S.CITY,
  location: S.CITY,
  locationPermission: S.CITY,
  fetch: S.CITY,
  calculation: S.TIMES,
  notifications: S.ALERTS,
  fajrAlarm: S.ALARMS,
  fridayAlarm: S.ALARMS,
  complete: S.ALARMS,
};

/** A saved step as this build reads it: a retired id gives its successor. */
export const readSavedStep = (value: unknown): OnboardingStepId | null => {
  if (isOnboardingStepId(value)) return value;
  return typeof value === "string" && Object.hasOwn(RETIRED_STEP, value)
    ? RETIRED_STEP[value]
    : null;
};

/** The gate's walk: the whole first run, or a 2.x user's V3 choices. */
export const ONBOARDING_PATH = { FIRST_RUN: "firstRun", UPGRADE: "upgrade" } as const;
export type OnboardingPath = (typeof ONBOARDING_PATH)[keyof typeof ONBOARDING_PATH];

/** testIDs of the flow's parts, for the Maestro flows and the tests. */
/** The mark's square in points; `inset` trims the canvas to a thin margin. */
export const ONBOARDING_MARK = { size: 112, inset: 1.4 } as const;

export const ONBOARDING_PART = {
  MARK: "onboarding-mark",
  FRAME: "onboarding-frame",
  TOP_BAR: "onboarding-top-bar",
  BOTTOM_BAR: "onboarding-bottom-bar",
  CONTINUE: "onboarding-continue",
  SKIP: "onboarding-skip",
  BACK: "onboarding-back",
  PROGRESS: "onboarding-progress",
  PROGRESS_FILL: "onboarding-progress-fill",
  /** The line about counting, over the last step's bottom bar. */
  USAGE_LINE: "onboarding-usage-line",
  PREVIEW: "onboarding-preview",
  TRANSITION: "onboarding-transition",
  CHOOSE_CITY: "onboarding-choose-city",
  /** The city picker's scroll view, and the column it scrolls. */
  CITY_SCROLL: "onboarding-city-scroll",
  CITY_BODY: "onboarding-city-body",
  NOTIFICATIONS_DENIED: "onboarding-notifications-denied",
  /** Prefix: each item's tick is `${ALARM_TICK}-${item id}`. */
  ALARM_TICK: "onboarding-alarm-tick",
  LANDING_FLOW: "onboarding-landing-flow",
  LOADING: "onboarding-loading",
  LOADING_SPINNER: "onboarding-loading-spinner",
} as const;

/** What the frame draws around a step: the sky alone; the brand and the way on;
 * or those with Skip and the progress track. */
export const FRAME_MODE = { BARE: "bare", BRAND: "brand", CHROME: "chrome" } as const;
export type FrameMode = (typeof FRAME_MODE)[keyof typeof FRAME_MODE];

/** The way a step change moves through the column. */
export const STEP_DIRECTION = { FORWARD: 1, BACK: -1 } as const;
export type StepDirection = (typeof STEP_DIRECTION)[keyof typeof STEP_DIRECTION];

/** Step motion: enter offset, durations and the ease-out curve. */
export const STEP_MOTION = {
  ENTER_PX: 24,
  FORWARD_MS: 260,
  BACK_MS: 240,
  CURVE: [0.2, 0.72, 0.2, 1],
} as const;

/** Frame input pause after a step arrives; a double tap moves once. */
export const STEP_LOCK_MS = STEP_MOTION.FORWARD_MS;

/** A stalled store load stops holding the column back after this long. */
export const ONBOARDING_HYDRATION_TIMEOUT_MS = 5000;

/** A read with no answer by now keeps what is known; a first read is a no. */
export const NATIVE_READ_TIMEOUT_MS = 3000;

/** A column read within this shows the bare sky, never a loading flash. */
export const ONBOARDING_LOADING_DELAY_MS = 300;

/** What the City step shows; a "no" is a view of its own for the reader's focus. */
export const CITY_VIEW = {
  CHOICE: "choice",
  DENIED: "denied",
  FINDING: "finding",
  FAILED: "failed",
  PICKER: "picker",
} as const;
export type CityView = (typeof CITY_VIEW)[keyof typeof CITY_VIEW];

/** The fetch step waits this long before its one silent retry. */
export const FETCH_RETRY_MS = 1500;

/** One fetch attempt with no answer by now counts as failed. */
export const FETCH_ATTEMPT_TIMEOUT_MS = 20000;

/** What the alerts step knows of the phone's notification permission. */
export const ALERTS_ANSWER = { OPEN: "open", GRANTED: "granted", REFUSED: "refused" } as const;
export type AlertsAnswer = (typeof ALERTS_ANSWER)[keyof typeof ALERTS_ANSWER];

/** A settings screen that has not taken the app away by now never opened. */
export const SETTINGS_OPEN_GRACE_MS = 1000;

/** The crossfade from the last step to Today. */
export const LANDING_MS = 320;
