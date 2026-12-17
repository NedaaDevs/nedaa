import {
  FOUR_STEP_ORDER,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  TWO_PAGE_UPGRADE_ORDER,
  type FourStepId,
  type OnboardingPath,
  type OnboardingStepId,
  type TwoPageUpgradeId,
} from "@/constants/Onboarding";

/** What the column reads from the device and the session. */
export type ColumnInput = {
  languageRequested: boolean;
  /** A city stored before this run; the upgrade path then asks for no place. */
  hadCity: boolean;
  notificationsGranted: boolean;
  /** The OS has never asked for notifications on this device. */
  notificationsUndetermined: boolean;
  /** This phone can ring alarms, whatever times it has stored. */
  alarmsSupported: boolean;
};

/** The column's input, and whether this person has a reader to choose. */
export type WalkInput = ColumnInput & { offersReader: boolean };

/** A step's place in `order`; -1 for a step the order lacks. */
export const stepRank = (order: readonly OnboardingStepId[], id: OnboardingStepId) =>
  order.indexOf(id);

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

/** Shown steps count with the column, so a step that leaves keeps its place. */
export const countedPlace = (
  { order, uncounted }: Walk,
  column: readonly OnboardingStepId[],
  shown: ReadonlySet<OnboardingStepId>,
  id: OnboardingStepId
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
};

/** What both walks share. */
const WALK_RULES = {
  uncounted: new Set<OnboardingStepId>([S.WELCOME, S.LANGUAGE, S.WHATS_NEW, S.READER]),
  bare: new Set<OnboardingStepId>([S.WELCOME]),
} satisfies Partial<Walk>;

const WALKS: Record<OnboardingPath, Walk> = {
  [ONBOARDING_PATH.FIRST_RUN]: {
    ...WALK_RULES,
    order: FOUR_STEP_ORDER,
    column: fourStepColumn,
  },
  [ONBOARDING_PATH.UPGRADE]: {
    ...WALK_RULES,
    order: TWO_PAGE_UPGRADE_ORDER,
    column: twoPageUpgradeColumn,
  },
};

/** The walk this build opens for a path. */
export const walkFor = (path: OnboardingPath): Walk => WALKS[path];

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
  if (saved === null) return null;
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
