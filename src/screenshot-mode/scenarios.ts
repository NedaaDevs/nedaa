import {
  SCREENSHOT_PLACE,
  type ScreenshotPlace,
  SCREENSHOT_SCENARIO,
  type ScreenshotScenario,
} from "@/constants/Screenshot";

type ScenarioData = Readonly<{
  // The city's wall clock, with its UTC offset; null runs on the real clock.
  now: string | null;
  place: ScreenshotPlace;
}>;

// Istanbul shows prayer times and a Qibla bearing that both read as real.
export const SCREENSHOT_SCENARIOS: Record<ScreenshotScenario, ScenarioData> = {
  // Thursday 22 April 2027, 15 Dhu al-Qadah 1448: a white day, Dhuhr next.
  [SCREENSHOT_SCENARIO.ORDINARY_DAY]: {
    now: "2027-04-22T10:46:00+03:00",
    place: SCREENSHOT_PLACE.ISTANBUL,
  },
  // Sunday 28 February 2027, 21 Ramadan 1448: a fast, Maghrib about an hour away.
  [SCREENSHOT_SCENARIO.RAMADAN_DAY]: {
    now: "2027-02-28T17:55:00+03:00",
    place: SCREENSHOT_PLACE.ISTANBUL,
  },
  // Saturday 15 May 2027, 9 Dhu al-Hijjah 1448: the day of Arafah.
  [SCREENSHOT_SCENARIO.DHUL_HIJJAH_DAY]: {
    now: "2027-05-15T10:46:00+03:00",
    place: SCREENSHOT_PLACE.ISTANBUL,
  },
  [SCREENSHOT_SCENARIO.TODAY]: { now: null, place: SCREENSHOT_PLACE.ISTANBUL },
};

/** The scenario's moment, in milliseconds. */
export const scenarioMoment = (scenario: ScreenshotScenario): number => {
  const { now } = SCREENSHOT_SCENARIOS[scenario];
  return now === null ? Date.now() : Date.parse(now);
};
