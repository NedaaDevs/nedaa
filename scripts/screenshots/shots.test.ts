import { SCREENSHOT_SCENARIO } from "@/constants/Screenshot";
import { describe, expect, test } from "bun:test";
import { SHOT_STEP } from "@/screenshot-mode/shotSteps";
import { SHOTS, isFilm, parseShots, shotFile, shotsByTheme } from "./shots.ts";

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
    const taken = new Set(parseShots(SHOTS).map((shot) => shot.scenario));
    const days = Object.values(SCREENSHOT_SCENARIO).filter(
      (scenario) => scenario !== SCREENSHOT_SCENARIO.TODAY
    );
    expect(days.filter((day) => !taken.has(day))).toEqual([]);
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
