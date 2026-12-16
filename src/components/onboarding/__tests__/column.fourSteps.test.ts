// The four-step first run and the two-page upgrade path, with the switch on.
import {
  countedPlace,
  countedSteps,
  holdCounted,
  offersReader,
  resolveIndex,
  walkFor,
  type WalkInput,
} from "@/components/onboarding/column";
import {
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  type OnboardingStepId,
} from "@/constants/Onboarding";
import { walkColumnFor } from "@/test-helpers/onboardingColumn";

jest.mock("@/constants/Onboarding", () => ({
  ...jest.requireActual("@/constants/Onboarding"),
  FOUR_STEP_ONBOARDING: true,
}));

const { FIRST_RUN, UPGRADE } = ONBOARDING_PATH;
const NONE_SHOWN: ReadonlySet<OnboardingStepId> = new Set();
/** "N of M" for each step of a column; null for a page outside the count. */
const places = (path: typeof FIRST_RUN | typeof UPGRADE, column: readonly OnboardingStepId[]) => {
  const { order, uncounted } = walkFor(path);
  return column.map((id) => {
    const place = countedPlace(order, column, NONE_SHOWN, id, uncounted);
    return place && `${place.current} of ${place.total}`;
  });
};

describe("the first run", () => {
  it.each<[string, Partial<WalkInput>, OnboardingStepId[], (string | null)[]]>([
    [
      "a new person whose phone can ring alarms",
      { alarmsSupported: true },
      [S.WELCOME, S.CITY, S.TIMES, S.ALERTS, S.ALARMS],
      [null, "1 of 4", "2 of 4", "3 of 4", "4 of 4"],
    ],
    [
      "a new person who asks for another language",
      { alarmsSupported: true, languageRequested: true },
      [S.WELCOME, S.LANGUAGE, S.CITY, S.TIMES, S.ALERTS, S.ALARMS],
      [null, null, "1 of 4", "2 of 4", "3 of 4", "4 of 4"],
    ],
    [
      "alerts already allowed",
      { alarmsSupported: true, notificationsGranted: true },
      [S.WELCOME, S.CITY, S.TIMES, S.ALARMS],
      [null, "1 of 3", "2 of 3", "3 of 3"],
    ],
    [
      "alarms not possible here",
      {},
      [S.WELCOME, S.CITY, S.TIMES, S.ALERTS],
      [null, "1 of 3", "2 of 3", "3 of 3"],
    ],
    [
      "neither alerts nor alarms to ask",
      { notificationsGranted: true },
      [S.WELCOME, S.CITY, S.TIMES],
      [null, "1 of 2", "2 of 2"],
    ],
  ])("has the steps and the total for %s", (_, patch, steps, count) => {
    const column = walkColumnFor(FIRST_RUN, patch);

    expect(column).toEqual(steps);
    expect(places(FIRST_RUN, column)).toEqual(count);
  });

  // A found city or a loaded day is the answer of a step, not a new step.
  it.each<[string, Partial<WalkInput>]>([
    ["a city is stored", { hasCity: true }],
    ["the automatic choice waits for its permission", { choseAutomaticLocation: true }],
    ["the times are stored", { hasCity: true, todayStored: true, fetchStarted: true }],
    ["an alarm is on", { todayStored: true, alarmsOffered: true, fajrAlarmOn: true }],
  ])("keeps the same steps once %s", (_, patch) => {
    expect(walkColumnFor(FIRST_RUN, { alarmsSupported: true, ...patch })).toEqual(
      walkColumnFor(FIRST_RUN, { alarmsSupported: true })
    );
  });

  it("never offers the reader page or the page about what is new", () => {
    const column = walkColumnFor(FIRST_RUN, { offersReader: true });

    expect(column).not.toContain(S.READER);
    expect(column).not.toContain(S.WHATS_NEW);
  });
});

describe("the upgrade path", () => {
  it.each<[string, Partial<WalkInput>, OnboardingStepId[], (string | null)[]]>([
    [
      "an upgrader with a 2.x Mushaf on the phone",
      { offersReader: true },
      [S.WHATS_NEW, S.READER],
      [null, null],
    ],
    ["an upgrader with no reader to choose", {}, [S.WHATS_NEW], [null]],
    [
      "an upgrader without a city",
      { offersReader: true, hadCity: false },
      [S.WHATS_NEW, S.READER, S.CITY, S.TIMES],
      [null, null, "1 of 2", "2 of 2"],
    ],
    [
      "an upgrader never asked about alerts",
      { offersReader: true, notificationsUndetermined: true },
      [S.WHATS_NEW, S.READER, S.ALERTS],
      [null, null, "1 of 1"],
    ],
    [
      "an upgrader who said no to alerts in 2.x",
      { notificationsGranted: false, notificationsUndetermined: false },
      [S.WHATS_NEW],
      [null],
    ],
  ])("has the pages and the total for %s", (_, patch, steps, count) => {
    const column = walkColumnFor(UPGRADE, patch);

    expect(column).toEqual(steps);
    expect(places(UPGRADE, column)).toEqual(count);
  });

  it("never offers the alarms step", () => {
    expect(walkColumnFor(UPGRADE, { alarmsSupported: true, hadCity: false })).not.toContain(
      S.ALARMS
    );
  });

  // A city picked on the path keeps the step it was picked in.
  it("keeps the city and times steps once a city is picked on the path", () => {
    expect(walkColumnFor(UPGRADE, { hadCity: false, hasCity: true, todayStored: true })).toEqual([
      S.WHATS_NEW,
      S.CITY,
      S.TIMES,
    ]);
  });
});

describe("offersReader", () => {
  const ON_2X = { startedEarlier: true, hasEdition: true, engineRuns: true };

  it.each<[string, Partial<typeof ON_2X>, boolean]>([
    ["started on 2.x, with an edition, on a phone that runs the reader", {}, true],
    ["started on 3.x", { startedEarlier: false }, false],
    ["no 2.x Mushaf edition on the phone", { hasEdition: false }, false],
    ["a phone that cannot run the new reader", { engineRuns: false }, false],
  ])("answers for %s", (_, patch, expected) => {
    expect(offersReader({ ...ON_2X, ...patch })).toBe(expected);
  });
});

describe("the count, held from the first counted step", () => {
  const walk = walkFor(FIRST_RUN);
  const held = countedSteps(walk, walkColumnFor(FIRST_RUN, { alarmsSupported: true }));

  // The last step has none after it, so a step that left would pull back.
  it("keeps a step whose question the phone has answered since", () => {
    const granted = walkColumnFor(FIRST_RUN, { alarmsSupported: true, notificationsGranted: true });

    expect(holdCounted(walk, granted, held)).toEqual([
      S.WELCOME,
      S.CITY,
      S.TIMES,
      S.ALERTS,
      S.ALARMS,
    ]);
  });

  it("adds no step that was not there when the count opened", () => {
    const withoutAlarms = countedSteps(walk, walkColumnFor(FIRST_RUN));

    expect(
      holdCounted(walk, walkColumnFor(FIRST_RUN, { alarmsSupported: true }), withoutAlarms)
    ).not.toContain(S.ALARMS);
  });

  it("lets the language page come and go, as it is not counted", () => {
    const language = walkColumnFor(FIRST_RUN, { alarmsSupported: true, languageRequested: true });

    expect(holdCounted(walk, language, held)).toContain(S.LANGUAGE);
    expect(
      holdCounted(walk, walkColumnFor(FIRST_RUN, { alarmsSupported: true }), held)
    ).not.toContain(S.LANGUAGE);
  });
});

// The step a build with the longer flow saved, and where it opens now.
describe("a step saved by the longer first run", () => {
  const walk = walkFor(FIRST_RUN);
  const opensAt = (saved: OnboardingStepId, patch: Partial<WalkInput> = {}) => {
    const column = walkColumnFor(FIRST_RUN, { alarmsSupported: true, ...patch });
    return column[resolveIndex(walk.order, column, walk.resume(saved))];
  };

  it.each<[OnboardingStepId, OnboardingStepId]>([
    [S.WELCOME, S.WELCOME],
    // The request is not saved, so a resumed language page is behind.
    [S.LANGUAGE, S.CITY],
    [S.NUMERALS, S.CITY],
    [S.APPEARANCE, S.CITY],
    [S.TEXT_SIZE, S.CITY],
    [S.LOCATION, S.CITY],
    [S.LOCATION_PERMISSION, S.CITY],
    [S.FETCH, S.CITY],
    [S.CALCULATION, S.TIMES],
    [S.NOTIFICATIONS, S.ALERTS],
    [S.FAJR_ALARM, S.ALARMS],
    [S.FRIDAY_ALARM, S.ALARMS],
    [S.COMPLETE, S.ALARMS],
  ])("%s opens %s", (saved, expected) => {
    expect(opensAt(saved)).toBe(expected);
  });

  it.each([S.CITY, S.TIMES, S.ALERTS, S.ALARMS])("%s opens itself", (saved) => {
    expect(opensAt(saved)).toBe(saved);
  });

  it("opens the next step when its own is left out, else the last", () => {
    expect(opensAt(S.NOTIFICATIONS, { notificationsGranted: true })).toBe(S.ALARMS);
    expect(opensAt(S.COMPLETE, { alarmsSupported: false })).toBe(S.ALERTS);
  });

  it("starts at the beginning with no saved step", () => {
    expect(walk.resume(null)).toBeNull();
  });
});
