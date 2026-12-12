import {
  SCREENSHOT_PLACE,
  SCREENSHOT_SCENARIO,
  type ScreenshotScenario,
} from "@/constants/Screenshot";
import { formatInTimeZone } from "date-fns-tz";

import { SCREENSHOT_PLACES } from "@/screenshot-mode/places";
import { AppLocale } from "@/enums/app";
import { SCREENSHOT_SCENARIOS, scenarioMoment } from "@/screenshot-mode/scenarios";

const SET_DAYS = (Object.keys(SCREENSHOT_SCENARIOS) as ScreenshotScenario[]).flatMap((scenario) => {
  const { now } = SCREENSHOT_SCENARIOS[scenario];
  return now === null ? [] : [{ scenario, now }];
});

describe("the screenshot scenarios", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  // The city's offset is part of the moment: 17:55+03:00 is 14:55 UTC.
  it.each(SET_DAYS)("reads $scenario at its own city clock", ({ scenario, now }) => {
    jest.useFakeTimers({ now: Date.parse("2026-12-10T09:00:00Z") });
    expect(new Date(scenarioMoment(scenario)).toISOString()).toBe(new Date(now).toISOString());
    expect(scenarioMoment(scenario)).not.toBe(Date.now());
  });

  // Widgets read the real clock, so their shots need the app on it too.
  it("runs today on the real clock", () => {
    jest.useFakeTimers({ now: Date.parse("2026-12-10T09:00:00Z") });
    expect(scenarioMoment(SCREENSHOT_SCENARIO.TODAY)).toBe(Date.parse("2026-12-10T09:00:00Z"));
  });

  // A wrong offset would set the shot an hour off in its own city.
  it.each(SET_DAYS)("writes $scenario in its city's own offset", ({ scenario, now }) => {
    const { timezone } = SCREENSHOT_PLACES[SCREENSHOT_SCENARIOS[scenario].place];
    expect(formatInTimeZone(Date.parse(now), timezone, "xxx")).toBe(now.slice(-6));
  });

  it.each([
    [SCREENSHOT_SCENARIO.LONDON_DAY, SCREENSHOT_PLACE.LONDON],
    [SCREENSHOT_SCENARIO.LONDON_NIGHT, SCREENSHOT_PLACE.LONDON],
    [SCREENSHOT_SCENARIO.MAKKAH_DAY, SCREENSHOT_PLACE.MAKKAH],
    [SCREENSHOT_SCENARIO.MAKKAH_NIGHT, SCREENSHOT_PLACE.MAKKAH],
    [SCREENSHOT_SCENARIO.KUALA_LUMPUR_DAY, SCREENSHOT_PLACE.KUALA_LUMPUR],
    [SCREENSHOT_SCENARIO.KUALA_LUMPUR_NIGHT, SCREENSHOT_PLACE.KUALA_LUMPUR],
    [SCREENSHOT_SCENARIO.KARACHI_DAY, SCREENSHOT_PLACE.KARACHI],
    [SCREENSHOT_SCENARIO.KARACHI_NIGHT, SCREENSHOT_PLACE.KARACHI],
  ])("sets %s in %s", (scenario, place) => {
    expect(SCREENSHOT_SCENARIOS[scenario].place).toBe(place);
  });
});

describe("the screenshot places", () => {
  // The Urdu still names Karachi in its own script.
  it("names Karachi in Urdu", () => {
    expect(SCREENSHOT_PLACES[SCREENSHOT_PLACE.KARACHI].names[AppLocale.UR]).toEqual({
      city: "کراچی",
      country: "پاکستان",
    });
  });
});
