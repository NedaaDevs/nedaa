import { describe, expect, test } from "bun:test";
import { SCREENSHOT_TOKEN_PATTERN, SCREENSHOT_SCENARIO } from "@/constants/Screenshot";
import { parseScreenshotDeepLink } from "@/screenshot-mode/parseScreenshotDeepLink";
import { AppLocale } from "@/enums/app";
import { SHOT_STEP } from "@/screenshot-mode/shotSteps";
import { captureRequest, scenarioRequest, shotRequest } from "./request.ts";

describe("captureRequest", () => {
  const job = { screen: "qibla", locale: AppLocale.UR, theme: "dark" } as const;

  test("builds a link the app reads back to the same capture", () => {
    const request = captureRequest(job);
    expect(parseScreenshotDeepLink(request.url)).toEqual({
      screen: "qibla",
      locale: AppLocale.UR,
      seed: request.seed,
      theme: "dark",
      shot: request.token,
      steps: [],
    });
  });

  test("carries a film's name and steps to the app", () => {
    const steps = [{ do: SHOT_STEP.NEXT_PAGE }, { do: SHOT_STEP.WAIT, ms: 900 }] as const;
    const request = shotRequest(
      { id: "page-turn", screen: "quran", seed: "al-kahf-page-293", steps: [...steps] },
      { locale: AppLocale.AR, theme: "dark" }
    );
    expect(parseScreenshotDeepLink(request.url)).toMatchObject({
      screen: "quran",
      seed: "al-kahf-page-293",
      id: "page-turn",
      steps,
    });
  });

  test("opens a shot on its scenario's day", () => {
    const request = shotRequest(
      {
        id: "ramadan-times",
        screen: "prayer-times",
        seed: "makkah-dhuhr-1h33m",
        steps: [],
        scenario: SCREENSHOT_SCENARIO.RAMADAN_DAY,
      },
      { locale: AppLocale.EN, theme: "light" }
    );
    expect(parseScreenshotDeepLink(request.url)).toMatchObject({ scenario: "ramadan-day" });
  });

  test("gives each capture its own token in the app's alphabet", () => {
    const a = captureRequest(job).token;
    const b = captureRequest(job).token;
    expect(a).not.toBe(b);
    expect(a).toMatch(SCREENSHOT_TOKEN_PATTERN);
  });
});

describe("scenarioRequest", () => {
  test("carries the scenario the app sets its day by", () => {
    const request = scenarioRequest(
      { screen: "prayer-times", seed: "makkah-dhuhr-1h33m", scenario: SCREENSHOT_SCENARIO.TODAY },
      { locale: AppLocale.EN, theme: "light" }
    );
    expect(parseScreenshotDeepLink(request.url)).toMatchObject({
      screen: "prayer-times",
      seed: "makkah-dhuhr-1h33m",
      scenario: "today",
      shot: request.token,
    });
  });
});

describe("shotRequest", () => {
  test("opens on the scenario its table gives the look", () => {
    const other = {
      light: SCREENSHOT_SCENARIO.ORDINARY_DAY,
      dark: SCREENSHOT_SCENARIO.RAMADAN_DAY,
    };
    const makkah = {
      light: SCREENSHOT_SCENARIO.MAKKAH_DAY,
      dark: SCREENSHOT_SCENARIO.MAKKAH_NIGHT,
    };
    const shot = {
      id: "t",
      screen: "prayer-times" as const,
      seed: "s",
      steps: [],
      scenarioBy: {
        [AppLocale.EN]: other,
        [AppLocale.AR]: makkah,
        [AppLocale.MS]: other,
        [AppLocale.UR]: other,
      },
    };
    const request = shotRequest(shot, { locale: AppLocale.AR, theme: "dark" });
    expect(parseScreenshotDeepLink(request.url)?.scenario).toBe(SCREENSHOT_SCENARIO.MAKKAH_NIGHT);
  });
});
