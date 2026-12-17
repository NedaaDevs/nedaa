import { PRAYER_ID, type PrayerId } from "@/constants/Prayer";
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
  // The prayer Today must name next at `now`; a shot that shows another fails.
  next?: PrayerId;
}>;

// Every scenario is set in Makkah, except the Qibla shots' Madinah day.
export const SCREENSHOT_SCENARIOS: Record<ScreenshotScenario, ScenarioData> = {
  // Thursday 22 April 2027, 15 Dhu al-Qadah 1448: a white day, Dhuhr next.
  [SCREENSHOT_SCENARIO.ORDINARY_DAY]: {
    now: "2027-04-22T10:46:00+03:00",
    place: SCREENSHOT_PLACE.MAKKAH,
  },
  // Sunday 28 February 2027, 21 Ramadan 1448: a fast; Makkah's Maghrib is at about
  // 18:24, so Maghrib is an hour away.
  [SCREENSHOT_SCENARIO.RAMADAN_DAY]: {
    now: "2027-02-28T17:25:00+03:00",
    place: SCREENSHOT_PLACE.MAKKAH,
  },
  // Saturday 15 May 2027, 9 Dhu al-Hijjah 1448: the day of Arafah.
  [SCREENSHOT_SCENARIO.DHUL_HIJJAH_DAY]: {
    now: "2027-05-15T10:46:00+03:00",
    place: SCREENSHOT_PLACE.MAKKAH,
  },
  [SCREENSHOT_SCENARIO.TODAY]: { now: null, place: SCREENSHOT_PLACE.MAKKAH },
  // Thursday 22 April 2027, by day with Asr next and by night with Isha next.
  [SCREENSHOT_SCENARIO.MAKKAH_DAY]: {
    now: "2027-04-22T14:30:00+03:00",
    place: SCREENSHOT_PLACE.MAKKAH,
    next: PRAYER_ID.ASR,
  },
  [SCREENSHOT_SCENARIO.MAKKAH_NIGHT]: {
    now: "2027-04-22T19:25:00+03:00",
    place: SCREENSHOT_PLACE.MAKKAH,
    next: PRAYER_ID.ISHA,
  },
  // Thursday 22 April 2027 at the ordinary day's hour, in Madinah.
  [SCREENSHOT_SCENARIO.MADINAH_DAY]: {
    now: "2027-04-22T10:46:00+03:00",
    place: SCREENSHOT_PLACE.MADINAH,
  },
};

/** The scenario's moment, in milliseconds. */
export const scenarioMoment = (scenario: ScreenshotScenario): number => {
  const { now } = SCREENSHOT_SCENARIOS[scenario];
  return now === null ? Date.now() : Date.parse(now);
};
