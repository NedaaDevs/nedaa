import {
  FIRST_RUN_STEP_ORDER,
  FOUR_STEP_ONBOARDING,
  FOUR_STEP_ORDER,
  LAST_STEP,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  STEP_ORDER,
  TWO_PAGE_UPGRADE_ORDER,
  UPGRADE_STEP_ORDER,
  type FirstRunStepId,
  type FourStepId,
  type OnboardingPath,
  type OnboardingStepId,
  type TwoPageUpgradeId,
  type UpgradeStepId,
} from "@/constants/Onboarding";

/** What the column reads from the device and the session. */
export type ColumnInput = {
  languageRequested: boolean;
  /** A city stored before this run or picked in it. */
  hasCity: boolean;
  /** A city stored before this run; the upgrade path then asks for no place. */
  hadCity: boolean;
  choseAutomaticLocation: boolean;
  locationPermissionGranted: boolean;
  todayStored: boolean;
  /** The fetch step has run in this session; it keeps its place. */
  fetchStarted: boolean;
  notificationsGranted: boolean;
  /** The OS has never asked for notifications on this device. */
  notificationsUndetermined: boolean;
  /** This phone can ring alarms, whatever times it has stored. */
  alarmsSupported: boolean;
  /** Alarms can ring here, at a verified place's times. */
  alarmsOffered: boolean;
  fajrAlarmOn: boolean;
  fridayAlarmOn: boolean;
};

/** The column's input, and whether this person has a reader to choose. */
export type WalkInput = ColumnInput & { offersReader: boolean };

/** A step's place in `order`; -1 for a step the order lacks. */
export const stepRank = (order: readonly OnboardingStepId[], id: OnboardingStepId) =>
  order.indexOf(id);

/** Whether the device has a place: a city, or a granted automatic choice. */
const isLocated = (input: ColumnInput) =>
  input.hasCity || (input.choseAutomaticLocation && input.locationPermissionGranted);

// A stored city answers the location question; no prime is needed.
const asksLocationPermission = (input: ColumnInput) =>
  !input.hasCity && input.choseAutomaticLocation && !input.locationPermissionGranted;

const showsFetch = (input: ColumnInput) =>
  isLocated(input) && (!input.todayStored || input.fetchStarted);

/** The first run's steps this device still needs, in order. */
export const onboardingColumn = (input: ColumnInput): OnboardingStepId[] => {
  const shows: Record<FirstRunStepId, boolean> = {
    [S.WELCOME]: true,
    [S.LANGUAGE]: input.languageRequested,
    [S.NUMERALS]: true,
    [S.APPEARANCE]: true,
    [S.TEXT_SIZE]: true,
    [S.LOCATION]: !input.hasCity,
    [S.LOCATION_PERMISSION]: asksLocationPermission(input),
    [S.FETCH]: showsFetch(input),
    [S.CALCULATION]: input.todayStored,
    [S.NOTIFICATIONS]: !input.notificationsGranted,
    [S.FAJR_ALARM]: input.alarmsOffered && !input.fajrAlarmOn,
    [S.FRIDAY_ALARM]: input.alarmsOffered && !input.fridayAlarmOn,
    [S.COMPLETE]: true,
  };
  return FIRST_RUN_STEP_ORDER.filter((id) => shows[id]);
};

/** The V3 choices, then only what the 2.x data lacks; never the alarms. */
export const upgradeColumn = (input: ColumnInput): OnboardingStepId[] => {
  const asksPlace = !input.hadCity;
  const shows: Record<UpgradeStepId, boolean> = {
    [S.UPGRADE_WELCOME]: true,
    [S.APPEARANCE]: true,
    [S.TEXT_SIZE]: true,
    [S.NUMERALS]: true,
    [S.LOCATION]: !input.hasCity,
    [S.LOCATION_PERMISSION]: asksLocationPermission(input),
    [S.FETCH]: asksPlace && showsFetch(input),
    [S.CALCULATION]: asksPlace && input.todayStored,
    // A user who said no in 2.x is not asked again.
    [S.NOTIFICATIONS]: input.notificationsUndetermined,
    [S.UPGRADE_COMPLETE]: true,
  };
  return UPGRADE_STEP_ORDER.filter((id) => shows[id]);
};

/** The four-step first run: each step here is one this phone still has to ask. */
const fourStepColumn = (input: WalkInput): OnboardingStepId[] => {
  const shows: Record<FourStepId, boolean> = {
    [S.WELCOME]: true,
    [S.LANGUAGE]: input.languageRequested,
    [S.CITY]: true,
    [S.TIMES]: true,
    [S.ALERTS]: !input.notificationsGranted,
    [S.ALARMS]: input.alarmsSupported,
  };
  return FOUR_STEP_ORDER.filter((id) => shows[id]);
};

/** The two upgrade pages, then only what the 2.x data lacks; never the alarms. */
const twoPageUpgradeColumn = (input: WalkInput): OnboardingStepId[] => {
  const shows: Record<TwoPageUpgradeId, boolean> = {
    [S.WHATS_NEW]: true,
    [S.READER]: input.offersReader,
    [S.CITY]: !input.hadCity,
    [S.TIMES]: !input.hadCity,
    // A user who said no in 2.x is not asked again.
    [S.ALERTS]: input.notificationsUndetermined,
  };
  return TWO_PAGE_UPGRADE_ORDER.filter((id) => shows[id]);
};

type ReaderFacts = {
  /** The person started before 3, or the start was never recorded. */
  startedEarlier: boolean;
  /** The edition the Classic reader opens is whole on the phone. */
  hasEdition: boolean;
  engineRuns: boolean;
};

/** Whether there is a reader to choose: an earlier one, and a phone for the new. */
export const offersReader = ({ startedEarlier, hasEdition, engineRuns }: ReaderFacts): boolean =>
  startedEarlier && hasEdition && engineRuns;

/** A step's place in the count: `current` of `total`, from 1. */
type CountedPlace = { current: number; total: number };

/** The longer flow's first and last pages stand outside its count. */
const UNCOUNTED: ReadonlySet<OnboardingStepId> = new Set([
  S.WELCOME,
  S.COMPLETE,
  S.UPGRADE_WELCOME,
  S.UPGRADE_COMPLETE,
]);

/**
 * Shown steps count with the column, so a step that leaves keeps its place.
 * `uncounted` is the walk's own set; left out, it is the longer flow's.
 */
export const countedPlace = (
  order: readonly OnboardingStepId[],
  column: readonly OnboardingStepId[],
  shown: ReadonlySet<OnboardingStepId>,
  id: OnboardingStepId,
  uncounted: ReadonlySet<OnboardingStepId> = UNCOUNTED
): CountedPlace | null => {
  const counted = order.filter(
    (step) => (shown.has(step) || column.includes(step)) && !uncounted.has(step)
  );
  const at = counted.indexOf(id);
  return at < 0 ? null : { current: at + 1, total: counted.length };
};

/** Index of a step in the column; a removed step maps to the next one. */
export const resolveIndex = (
  order: readonly OnboardingStepId[],
  column: readonly OnboardingStepId[],
  stepId: OnboardingStepId | null
): number => {
  if (stepId === null) return 0;
  const at = column.indexOf(stepId);
  if (at >= 0) return at;
  const next = column.findIndex((id) => stepRank(order, id) > stepRank(order, stepId));
  return next >= 0 ? next : column.length - 1;
};

/** One walk: its steps, its count, and how a person moves through and out. */
export type Walk = {
  /** Every step it can have, in order; its column is a subsequence of it. */
  order: readonly OnboardingStepId[];
  column: (input: WalkInput) => OnboardingStepId[];
  /** Pages with no "N of M". */
  uncounted: ReadonlySet<OnboardingStepId>;
  /** Pages drawn on the sky alone, with buttons of their own. */
  bare: ReadonlySet<OnboardingStepId>;
  /** The ready page that ends it, or null when its last step opens Today. */
  completion: OnboardingStepId | null;
  /** The counted steps settle when the first one opens. */
  keepsCount: boolean;
  /** Skip on a counted step opens Today; else it goes to the next step. */
  skipLeaves: boolean;
  /** The step a saved one opens; another build may have saved it. */
  resume: (saved: OnboardingStepId | null) => OnboardingStepId | null;
};

const longerWalk = (
  path: OnboardingPath,
  column: (input: ColumnInput) => OnboardingStepId[]
): Walk => ({
  order: STEP_ORDER[path],
  column,
  uncounted: UNCOUNTED,
  bare: UNCOUNTED,
  completion: LAST_STEP[path],
  keepsCount: false,
  skipLeaves: false,
  resume: (saved) => saved,
});

const LONGER_WALKS: Record<OnboardingPath, Walk> = {
  [ONBOARDING_PATH.FIRST_RUN]: longerWalk(ONBOARDING_PATH.FIRST_RUN, onboardingColumn),
  [ONBOARDING_PATH.UPGRADE]: longerWalk(ONBOARDING_PATH.UPGRADE, upgradeColumn),
};

/** The four-step flow's step that asks what each longer one asked. */
const TAKEN_OVER_BY: Partial<Record<OnboardingStepId, OnboardingStepId>> = {
  [S.NUMERALS]: S.CITY,
  [S.APPEARANCE]: S.CITY,
  [S.TEXT_SIZE]: S.CITY,
  [S.LOCATION]: S.CITY,
  [S.LOCATION_PERMISSION]: S.CITY,
  [S.FETCH]: S.CITY,
  [S.CALCULATION]: S.TIMES,
  [S.NOTIFICATIONS]: S.ALERTS,
  [S.FAJR_ALARM]: S.ALARMS,
  [S.FRIDAY_ALARM]: S.ALARMS,
  [S.COMPLETE]: S.ALARMS,
};

/** What both walks of the four-step flow share. */
const FOUR_STEP_RULES = {
  uncounted: new Set<OnboardingStepId>([S.WELCOME, S.LANGUAGE, S.WHATS_NEW, S.READER]),
  bare: new Set<OnboardingStepId>([S.WELCOME]),
  completion: null,
  keepsCount: true,
  skipLeaves: true,
  resume: (saved) => (saved === null ? null : (TAKEN_OVER_BY[saved] ?? saved)),
} satisfies Partial<Walk>;

const FOUR_STEP_WALKS: Record<OnboardingPath, Walk> = {
  [ONBOARDING_PATH.FIRST_RUN]: {
    ...FOUR_STEP_RULES,
    order: FOUR_STEP_ORDER,
    column: fourStepColumn,
  },
  [ONBOARDING_PATH.UPGRADE]: {
    ...FOUR_STEP_RULES,
    order: TWO_PAGE_UPGRADE_ORDER,
    column: twoPageUpgradeColumn,
  },
};

/** The walk this build opens for a path. */
export const walkFor = (path: OnboardingPath): Walk =>
  (FOUR_STEP_ONBOARDING ? FOUR_STEP_WALKS : LONGER_WALKS)[path];

/** The steps of a column that "N of M" counts. */
export const countedSteps = (
  { uncounted }: Walk,
  column: readonly OnboardingStepId[]
): OnboardingStepId[] => column.filter((id) => !uncounted.has(id));

/** The saved counted steps this walk can hold; null when it has none. */
export const resumedCount = (
  walk: Walk,
  saved: readonly OnboardingStepId[] | null
): OnboardingStepId[] | null => {
  if (!walk.keepsCount || saved === null) return null;
  const counted = countedSteps(walk, saved).filter((id) => walk.order.includes(id));
  return counted.length > 0 ? counted : null;
};

/** The column with its counted steps as `held`; no later answer moves them. */
export const holdCounted = (
  { order, uncounted }: Walk,
  column: readonly OnboardingStepId[],
  held: readonly OnboardingStepId[]
): OnboardingStepId[] =>
  order.filter((id) => (uncounted.has(id) ? column.includes(id) : held.includes(id)));
