import {
  SCREENSHOT_PLACE,
  SCREENSHOT_SCENARIO,
  type ScreenshotScenario,
} from "@/constants/Screenshot";
import { formatInTimeZone } from "date-fns-tz";

import { SCREENSHOT_PLACES } from "@/screenshot-mode/places";
import { AppLocale } from "@/enums/app";
import { PRAYER_ID } from "@/constants/Prayer";
import { ASR_SCHOOL, PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { SCREENSHOT_SCENARIOS, scenarioMoment } from "@/screenshot-mode/scenarios";

import { SHOTS } from "../../../scripts/screenshots/shots";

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

// The website still: each locale's light shot by day, its dark one by night.
const WEBSITE = SHOTS.find((shot) => shot.id === "website-prayer-times")?.scenarioBy;
const PROMISE = { light: PRAYER_ID.ASR, dark: PRAYER_ID.ISHA } as const;
const THEMES = Object.keys(PROMISE) as (keyof typeof PROMISE)[];

describe("a scenario's next prayer", () => {
  it.each(Object.values(AppLocale))("is promised for %s's light and dark stills", (locale) => {
    for (const theme of THEMES) {
      const scenario = WEBSITE?.[locale]?.[theme];
      expect(scenario && SCREENSHOT_SCENARIOS[scenario].next).toBe(PROMISE[theme]);
    }
  });

  it("is promised only by a scenario the website still uses", () => {
    const used = new Set(Object.values(WEBSITE ?? {}).flatMap((byTheme) => Object.values(byTheme)));
    const promising = (Object.keys(SCREENSHOT_SCENARIOS) as ScreenshotScenario[]).filter(
      (scenario) => SCREENSHOT_SCENARIOS[scenario].next !== undefined
    );
    expect(promising.filter((scenario) => !used.has(scenario))).toEqual([]);
  });
});

describe("the screenshot places", () => {
  const METHODS = PRAYER_TIME_PROVIDERS.ALADHAN.methods.map((method) => method.id);

  it.each(Object.values(SCREENSHOT_PLACE))(
    "fetches %s by a provider method, Shafi'i Asr",
    (place) => {
      const { calc } = SCREENSHOT_PLACES[place];
      expect(METHODS).toContain(calc.method);
      expect(calc.school).toBe(ASR_SCHOOL.SHAFI);
    }
  );

  // The Urdu still names Karachi in its own script.
  it("names Karachi in Urdu", () => {
    expect(SCREENSHOT_PLACES[SCREENSHOT_PLACE.KARACHI].names[AppLocale.UR]).toEqual({
      city: "کراچی",
      country: "پاکستان",
    });
  });
});
