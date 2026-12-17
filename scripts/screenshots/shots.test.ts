import { QIBLA_PRESET, SCREENSHOT_SCENARIO, type ScreenshotScenario } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { describe, expect, test } from "bun:test";
import { SHOT_STEP } from "@/screenshot-mode/shotSteps";
import { SCREENSHOT_SCREENS } from "@/constants/Screenshot";
import {
  MIN_FILM_MS,
  SHOTS,
  isFilm,
  parseShots,
  shotFile,
  shotsByTheme,
  type ShotInput,
} from "./shots.ts";

const S = SCREENSHOT_SCENARIO;

// One scenario for every locale's light shot and one for its dark shot.
type ByTheme = { light: ScreenshotScenario; dark: ScreenshotScenario };
const everyLocale = (light: ScreenshotScenario, dark: ScreenshotScenario) =>
  Object.fromEntries(Object.values(AppLocale).map((locale) => [locale, { light, dark }])) as Record<
    AppLocale,
    ByTheme
  >;

describe("the Qibla shot", () => {
  const qibla = SHOTS.filter((shot) => shot.screen === "qibla");

  test("shows the dial aligned, in Madinah", () => {
    expect(qibla.map(({ seed, scenario }) => ({ seed, scenario }))).toEqual([
      { seed: QIBLA_PRESET.MADINAH_ALIGNED_176, scenario: S.MADINAH_DAY },
    ]);
  });
});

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
    const scenarioBy = everyLocale(S.MAKKAH_DAY, S.MAKKAH_NIGHT);
    const [shot] = parseShots([{ id: "t", screen: "prayer-times", seed: "s", scenarioBy }]);
    expect(shot.scenarioBy).toEqual(scenarioBy);
  });

  test("a scenario table missing a locale is rejected", () => {
    const { [AppLocale.UR]: _ur, ...short } = everyLocale(S.MAKKAH_DAY, S.MAKKAH_NIGHT);
    const shot = { id: "t", screen: "prayer-times", seed: "s", scenarioBy: short };
    // @ts-expect-error A table without every locale fails the build too.
    const typed: ShotInput = shot;
    expect(() => parseShots([typed])).toThrow();
  });

  test("a shot sets one scenario or a table, not both", () => {
    const scenarioBy = everyLocale(S.MAKKAH_DAY, S.MAKKAH_NIGHT);
    expect(() =>
      parseShots([
        { id: "t", screen: "prayer-times", seed: "s", scenario: S.ORDINARY_DAY, scenarioBy },
      ])
    ).toThrow();
  });

  test("the website times are in Makkah for every language: Asr by day, Isha by night", () => {
    const shot = parseShots(SHOTS).find(({ id }) => id === "website-prayer-times");
    expect(shot?.scenarioBy).toEqual({
      [AppLocale.EN]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
      [AppLocale.AR]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
      [AppLocale.MS]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
      [AppLocale.UR]: { light: S.MAKKAH_DAY, dark: S.MAKKAH_NIGHT },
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

describe("the launch shots", () => {
  test("every shot sets a scenario, and every scenario it names is in Makkah or Madinah", () => {
    const scenarios: readonly string[] = [
      S.ORDINARY_DAY,
      S.RAMADAN_DAY,
      S.DHUL_HIJJAH_DAY,
      S.MAKKAH_DAY,
      S.MAKKAH_NIGHT,
      S.MADINAH_DAY,
    ];
    const named = (shot: (typeof SHOTS)[number]) => [
      ...(shot.scenario ? [shot.scenario] : []),
      ...Object.values(shot.scenarioBy ?? {}).flatMap((byTheme) => Object.values(byTheme)),
    ];
    const parsed = parseShots(SHOTS);
    expect(parsed.filter((shot) => named(shot).length === 0).map((shot) => shot.id)).toEqual([]);
    expect(
      parsed.filter((shot) => named(shot).some((scenario) => !scenarios.includes(scenario)))
    ).toEqual([]);
  });

  const shots = parseShots(SHOTS);
  const byId = (id: string) => shots.find((shot) => shot.id === id);
  const NEW_IDS = ["day-umrah", "quran-page", "website-quran-readalong", "quran-recitation-light"];
  // The app's shotSeeds jest test checks every shot's seed against the presets.
  // A static screen's film is the only one allowed under the minimum.
  const STATIC_FILMS = ["tools-grid"];

  test.each(NEW_IDS)("%s exists on a real screen", (id) => {
    const shot = byId(id);
    expect(shot).toBeDefined();
    expect(SCREENSHOT_SCREENS).toContain(shot!.screen);
  });

  test("day-umrah is the Umrah screen on the ordinary day", () => {
    expect(byId("day-umrah")).toMatchObject({
      screen: "umrah",
      seed: "tawaf-lap-4-of-7",
      scenario: S.ORDINARY_DAY,
    });
  });

  test("quran-page is a still", () => {
    expect(isFilm(byId("quran-page")!)).toBe(false);
  });

  test("the light recitation matches the dark one but for its theme", () => {
    const { id: _a, theme: lightTheme, ...light } = byId("quran-recitation-light")!;
    const { id: _b, theme: darkTheme, ...dark } = byId("quran-recitation")!;
    expect([lightTheme, darkTheme]).toEqual(["light", "dark"]);
    expect(light).toEqual(dark);
  });

  test("every film with motion runs the minimum length or more", () => {
    const short = shots
      .filter((shot) => isFilm(shot) && !STATIC_FILMS.includes(shot.id))
      .filter((shot) => shot.durationMs! < MIN_FILM_MS)
      .map((shot) => shot.id);
    expect(short).toEqual([]);
  });

  // Steps that wait out the clock on a still screen add length, not motion.
  test("a film's steps do something besides wait", () => {
    const idle = shots
      .filter((shot) => isFilm(shot) && !STATIC_FILMS.includes(shot.id))
      .filter((shot) => shot.steps.every((step) => step.do === SHOT_STEP.WAIT))
      .map((shot) => shot.id);
    expect(idle).toEqual([]);
  });

  test("a film's waits fill its length", () => {
    const off = shots
      .filter(isFilm)
      .filter(
        (shot) =>
          shot.steps.reduce((sum, step) => sum + (step.do === SHOT_STEP.WAIT ? step.ms : 0), 0) !==
          shot.durationMs
      )
      .map((shot) => shot.id);
    expect(off).toEqual([]);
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
