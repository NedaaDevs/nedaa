// The four-step first run and the two-page upgrade path.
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
  readSavedStep,
  type OnboardingStepId,
} from "@/constants/Onboarding";
import { walkColumnFor } from "@/test-helpers/onboardingColumn";

const { FIRST_RUN, UPGRADE } = ONBOARDING_PATH;
const NONE_SHOWN: ReadonlySet<OnboardingStepId> = new Set();
/** "N of M" for each step of a column; null for a page outside the count. */
const places = (path: typeof FIRST_RUN | typeof UPGRADE, column: readonly OnboardingStepId[]) => {
  const walk = walkFor(path);
  return column.map((id) => {
    const place = countedPlace(walk, column, NONE_SHOWN, id);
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
    expect(walkColumnFor(UPGRADE, { hadCity: false })).toEqual([S.WHATS_NEW, S.CITY, S.TIMES]);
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

// A step an earlier build saved, and where it opens now.
describe("a saved step", () => {
  const walk = walkFor(FIRST_RUN);
  const opensAt = (saved: string, patch: Partial<WalkInput> = {}) => {
    const column = walkColumnFor(FIRST_RUN, { alarmsSupported: true, ...patch });
    return column[resolveIndex(walk.order, column, readSavedStep(saved))];
  };

  it.each<[string, OnboardingStepId]>([
    [S.WELCOME, S.WELCOME],
    // The request is not saved, so a resumed language page is behind.
    [S.LANGUAGE, S.CITY],
    ["numerals", S.CITY],
    ["appearance", S.CITY],
    ["textSize", S.CITY],
    ["location", S.CITY],
    ["locationPermission", S.CITY],
    ["fetch", S.CITY],
    ["calculation", S.TIMES],
    ["notifications", S.ALERTS],
    ["fajrAlarm", S.ALARMS],
    ["fridayAlarm", S.ALARMS],
    ["complete", S.ALARMS],
  ])("%s opens %s", (saved, expected) => {
    expect(opensAt(saved)).toBe(expected);
  });

  it.each([S.CITY, S.TIMES, S.ALERTS, S.ALARMS])("%s opens itself", (saved) => {
    expect(opensAt(saved)).toBe(saved);
  });

  it("opens the next step when its own is left out, else the last", () => {
    expect(opensAt("notifications", { notificationsGranted: true })).toBe(S.ALARMS);
    expect(opensAt("complete", { alarmsSupported: false })).toBe(S.ALERTS);
  });

  it.each(["upgradeWelcome", "somethingElse", 4, null])("reads %p as no step", (saved) => {
    expect(readSavedStep(saved)).toBeNull();
  });
});
