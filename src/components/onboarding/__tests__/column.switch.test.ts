// The switch as it ships: which flow each walk is.
import { longerFirstRun, longerUpgrade } from "@/test-helpers/longerOnboardingColumns";
import { FIRST_RUN as NEW_PERSON } from "@/test-helpers/onboardingColumn";
import {
  countedPlace,
  walkFor,
  type ColumnInput,
  type Walk,
  type WalkInput,
} from "@/components/onboarding/column";
import {
  FIRST_RUN_STEP_ORDER,
  FOUR_STEP_ONBOARDING,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  UPGRADE_STEP_ORDER,
} from "@/constants/Onboarding";

const { FIRST_RUN, UPGRADE } = ONBOARDING_PATH;

// Every mix of the answers the longer flow depends on.
const FLAGS = [
  "languageRequested",
  "hasCity",
  "hadCity",
  "choseAutomaticLocation",
  "locationPermissionGranted",
  "todayStored",
  "fetchStarted",
  "notificationsGranted",
  "notificationsUndetermined",
  "alarmsOffered",
  "fajrAlarmOn",
  "fridayAlarmOn",
] as const satisfies readonly (keyof ColumnInput)[];
const MIXES: WalkInput[] = Array.from({ length: 2 ** FLAGS.length }, (_, bits) => ({
  ...NEW_PERSON,
  ...Object.fromEntries(FLAGS.map((flag, at) => [flag, (bits & (1 << at)) !== 0])),
  // The longer flow ignores these two, so either one used here would show.
  alarmsSupported: true,
  offersReader: true,
}));

describe("with the switch off", () => {
  it("is off", () => {
    expect(FOUR_STEP_ONBOARDING).toBe(false);
  });

  it("the first run is the longer flow, whatever the phone answers", () => {
    for (const mix of MIXES) {
      expect(walkFor(FIRST_RUN).column(mix)).toEqual(longerFirstRun(mix));
    }
  });

  it("the upgrade path is the longer one, whatever the phone answers", () => {
    for (const mix of MIXES) {
      expect(walkFor(UPGRADE).column(mix)).toEqual(longerUpgrade(mix));
    }
  });

  it.each<[string, Walk, object]>([
    [
      "first run",
      walkFor(FIRST_RUN),
      { order: FIRST_RUN_STEP_ORDER, completion: S.COMPLETE, keepsCount: false, skipLeaves: false },
    ],
    [
      "upgrade path",
      walkFor(UPGRADE),
      {
        order: UPGRADE_STEP_ORDER,
        completion: S.UPGRADE_COMPLETE,
        keepsCount: false,
        skipLeaves: false,
      },
    ],
  ])("the %s keeps its order, its ready page, its live count and its Skip", (_, walk, rules) => {
    expect(walk).toMatchObject(rules);
    expect(walk.order.map(walk.resume)).toEqual(walk.order);
  });

  it("the pages outside the count are the ones drawn without bars", () => {
    for (const walk of [walkFor(FIRST_RUN), walkFor(UPGRADE)]) {
      const uncounted = walk.order.filter(
        (id) => countedPlace(walk.order, walk.order, new Set(), id, walk.uncounted) === null
      );
      expect(uncounted).toEqual(walk.order.filter((id) => walk.bare.has(id)));
    }
  });
});
