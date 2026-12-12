import { SCREENSHOT_SCENARIO, type ScreenshotScenario } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { describe, expect, test } from "bun:test";
import { SHOT_STEP } from "@/screenshot-mode/shotSteps";
import { SHOTS, isFilm, parseShots, shotFile, shotsByTheme, type ShotInput } from "./shots.ts";

const S = SCREENSHOT_SCENARIO;

// One scenario for every locale's light shot and one for its dark shot.
type ByTheme = { light: ScreenshotScenario; dark: ScreenshotScenario };
const everyLocale = (light: ScreenshotScenario, dark: ScreenshotScenario) =>
  Object.fromEntries(Object.values(AppLocale).map((locale) => [locale, { light, dark }])) as Record<
    AppLocale,
    ByTheme
  >;

describe("shot file", () => {
  test("every shot in the file is valid", () => {
    expect(() => parseShots(SHOTS)).not.toThrow();
  });

  test("a still has no steps and no length", () => {
    const [still] = parseShots([{ id: "qibla-still", screen: "qibla", seed: "s" }]);
    expect(still.steps).toEqual([]);
    expect(isFilm(still)).toBe(false);
  });

  test("a film needs a length", () => {
    expect(() =>
      parseShots([{ id: "f", screen: "quran", seed: "s", steps: [{ do: SHOT_STEP.NEXT_PAGE }] }])
    ).toThrow();
  });

  test("a still cannot carry steps without a length", () => {
    expect(() =>
      parseShots([{ id: "f", screen: "quran", seed: "s", steps: [{ do: SHOT_STEP.DISMISS }] }])
    ).toThrow();
  });

  test("a shot names a scenario the app has", () => {
    const shot = { id: "day", screen: "qibla", seed: "s" };
    expect(parseShots([{ ...shot, scenario: "ramadan-day" }])[0].scenario).toBe("ramadan-day");
    expect(() => parseShots([{ ...shot, scenario: "eid-day" }])).toThrow();
  });

  // Today is the widgets' real day, which their own script opens.
  test("every scenario day is taken by a shot", () => {
    const taken = new Set(
      parseShots(SHOTS).flatMap((shot) => [
        shot.scenario,
        ...Object.values(shot.scenarioBy ?? {}).flatMap((byTheme) => Object.values(byTheme)),
      ])
    );
    const days = Object.values(SCREENSHOT_SCENARIO).filter(
      (scenario) => scenario !== SCREENSHOT_SCENARIO.TODAY
    );
    expect(days.filter((day) => !taken.has(day))).toEqual([]);
  });

  test("a shot can set its scenario by locale and theme", () => {
    const scenarioBy = everyLocale(S.LONDON_DAY, S.LONDON_NIGHT);
    const [shot] = parseShots([{ id: "t", screen: "prayer-times", seed: "s", scenarioBy }]);
    expect(shot.scenarioBy).toEqual(scenarioBy);
  });

  test("a scenario table missing a locale is rejected", () => {
    const { [AppLocale.UR]: _ur, ...short } = everyLocale(S.LONDON_DAY, S.LONDON_NIGHT);
    const shot = { id: "t", screen: "prayer-times", seed: "s", scenarioBy: short };
    // @ts-expect-error A table without every locale fails the build too.
    const typed: ShotInput = shot;
    expect(() => parseShots([typed])).toThrow();
  });

  test("a shot sets one scenario or a table, not both", () => {
    const scenarioBy = everyLocale(S.LONDON_DAY, S.LONDON_NIGHT);
    expect(() =>
      parseShots([
        { id: "t", screen: "prayer-times", seed: "s", scenario: S.ORDINARY_DAY, scenarioBy },
      ])
    ).toThrow();
  });

  test("the website times are in each language's city: Asr by day, Isha by night", () => {
    const shot = parseShots(SHOTS).find(({ id }) => id === "website-prayer-times");
    expect(shot?.scenarioBy).toEqual({
      [AppLocale.EN]: { light: S.LONDON_DAY, dark: S.LONDON_NIGHT },
      [AppLocale.AR]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
      [AppLocale.MS]: { light: S.KUALA_LUMPUR_DAY, dark: S.KUALA_LUMPUR_NIGHT },
      [AppLocale.UR]: { light: S.KARACHI_DAY, dark: S.KARACHI_NIGHT },
    });
  });

  test("ids are unique", () => {
    const shot = { id: "same", screen: "qibla", seed: "s" };
    expect(() => parseShots([shot, shot])).toThrow("same");
  });

  test("a step outside the vocabulary is rejected", () => {
    expect(() =>
      parseShots([
        { id: "f", screen: "qibla", seed: "s", durationMs: 1000, steps: [{ do: "tap" }] },
      ])
    ).toThrow();
  });

  test("files a still as a png and a film as an mp4, by platform, look and device", () => {
    const [still, film] = parseShots([
      { id: "a", screen: "qibla", seed: "s" },
      { id: "b", screen: "quran", seed: "s", durationMs: 1, steps: [{ do: SHOT_STEP.NEXT_PAGE }] },
    ]);
    const where = { platform: "ios", locale: "ar", theme: "dark", device: "iphone-69" };
    expect(shotFile(still, where)).toBe("ios/ar/dark/iphone-69/a.png");
    expect(shotFile(film, where)).toBe("ios/ar/dark/iphone-69/b.mp4");
  });
});

describe("shotsByTheme", () => {
  const [free, dark] = parseShots([
    { id: "free", screen: "qibla", seed: "makkah" },
    { id: "dark", screen: "quran", seed: "al-kahf-page-293", theme: "dark" },
  ]);

  test("runs a pinned shot in its own theme, even when the run asks another", () => {
    expect(shotsByTheme([free, dark], ["light"])).toEqual([
      { theme: "light", shots: [free] },
      { theme: "dark", shots: [dark] },
    ]);
  });

  test("runs a pinned shot once, in its theme only", () => {
    expect(shotsByTheme([free, dark], ["light", "dark"])).toEqual([
      { theme: "light", shots: [free] },
      { theme: "dark", shots: [free, dark] },
    ]);
  });

  test("leaves out a theme with nothing to take", () => {
    expect(shotsByTheme([dark], ["light"])).toEqual([{ theme: "dark", shots: [dark] }]);
  });
});
