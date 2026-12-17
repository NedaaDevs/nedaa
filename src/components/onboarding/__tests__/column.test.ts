import { countedPlace, resolveIndex, stepRank, walkFor } from "@/components/onboarding/column";
import {
  FOUR_STEP_ORDER,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  TWO_PAGE_UPGRADE_ORDER,
  type OnboardingStepId,
} from "@/constants/Onboarding";
import { walkColumnFor } from "@/test-helpers/onboardingColumn";

const FIRST_RUN = walkFor(ONBOARDING_PATH.FIRST_RUN);
const UPGRADE = walkFor(ONBOARDING_PATH.UPGRADE);

describe("stepRank", () => {
  it("ranks the steps in the order it is given", () => {
    for (const order of [FOUR_STEP_ORDER, TWO_PAGE_UPGRADE_ORDER]) {
      expect(order.map((id) => stepRank(order, id))).toEqual(order.map((_, index) => index));
    }
  });
});

describe("resolveIndex", () => {
  const column = walkColumnFor(ONBOARDING_PATH.FIRST_RUN, { alarmsSupported: true });

  it("finds the step by id", () => {
    expect(resolveIndex(FOUR_STEP_ORDER, column, S.TIMES)).toBe(column.indexOf(S.TIMES));
  });

  // A step that leaves the column resolves to the next step still shown.
  it("a removed step resolves forward", () => {
    const without = column.filter((id) => id !== S.ALERTS);
    expect(without[resolveIndex(FOUR_STEP_ORDER, without, S.ALERTS)]).toBe(S.ALARMS);
  });

  it("resolves a removed step forward in the order it is given", () => {
    const upgrade = [S.WHATS_NEW, S.ALERTS];

    expect(upgrade[resolveIndex(TWO_PAGE_UPGRADE_ORDER, upgrade, S.READER)]).toBe(S.ALERTS);
  });

  it("gives a removed last step the last one left", () => {
    const without = column.filter((id) => id !== S.ALARMS);
    expect(without[resolveIndex(FOUR_STEP_ORDER, without, S.ALARMS)]).toBe(S.ALERTS);
  });

  it("starts at the beginning with no step", () => {
    expect(resolveIndex(FOUR_STEP_ORDER, column, null)).toBe(0);
  });
});

describe("countedPlace", () => {
  const column = [S.WELCOME, S.LANGUAGE, S.CITY, S.TIMES];
  const NONE_SHOWN = new Set<OnboardingStepId>();

  it("leaves Welcome and the language page outside the count", () => {
    expect(countedPlace(FIRST_RUN, column, NONE_SHOWN, S.WELCOME)).toBeNull();
    expect(countedPlace(FIRST_RUN, column, NONE_SHOWN, S.LANGUAGE)).toBeNull();
  });

  it("counts from the city step, over the column less the uncounted pages", () => {
    expect(countedPlace(FIRST_RUN, column, NONE_SHOWN, S.CITY)).toEqual({ current: 1, total: 2 });
    expect(countedPlace(FIRST_RUN, column, NONE_SHOWN, S.TIMES)).toEqual({ current: 2, total: 2 });
  });

  it("gives a step neither shown nor in the column no place", () => {
    expect(countedPlace(FIRST_RUN, column, NONE_SHOWN, S.ALERTS)).toBeNull();
  });

  it("keeps the place of a shown step that left the column", () => {
    const shown = new Set<OnboardingStepId>([S.WELCOME, S.CITY, S.TIMES, S.ALERTS]);
    const withoutAlerts = [S.WELCOME, S.CITY, S.TIMES, S.ALARMS];
    expect(countedPlace(FIRST_RUN, withoutAlerts, shown, S.ALARMS)).toEqual({
      current: 4,
      total: 4,
    });
  });

  it("leaves What is new and the reader page outside the upgrade count", () => {
    const upgrade = walkColumnFor(ONBOARDING_PATH.UPGRADE, {
      offersReader: true,
      hadCity: false,
      notificationsUndetermined: true,
    });

    expect(countedPlace(UPGRADE, upgrade, NONE_SHOWN, S.WHATS_NEW)).toBeNull();
    expect(countedPlace(UPGRADE, upgrade, NONE_SHOWN, S.READER)).toBeNull();
    expect(countedPlace(UPGRADE, upgrade, NONE_SHOWN, S.CITY)).toEqual({ current: 1, total: 3 });
    expect(countedPlace(UPGRADE, upgrade, NONE_SHOWN, S.ALERTS)).toEqual({ current: 3, total: 3 });
  });
});
