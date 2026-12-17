import { SCREENSHOT_PLACE, type ScreenshotPlace } from "@/constants/Screenshot";
import { placeOfPreset } from "@/screenshot-mode/places";
import { presets } from "@/screenshot-mode/presets";
import { SCREENSHOT_SCENARIOS } from "@/screenshot-mode/scenarios";

import { SHOTS, parseShots } from "../../../../scripts/screenshots/shots";

// The capture scripts run under Bun, which cannot load the app's presets.
describe("the capture scripts' shot file", () => {
  it("opens only seeds the app has", () => {
    const missing = parseShots(SHOTS).filter((shot) => !(shot.seed in presets[shot.screen]));
    expect(missing.map((shot) => `${shot.screen}/${shot.seed}`)).toEqual([]);
  });

  // Every shot is set in Makkah, except the Qibla shots, which are set in Madinah.
  it("sets every shot in Makkah, and the Qibla shots in Madinah", () => {
    const reached = (shot: ReturnType<typeof parseShots>[number]) => {
      const scenarios = [
        ...(shot.scenario ? [shot.scenario] : []),
        ...Object.values(shot.scenarioBy ?? {}).flatMap((byTheme) => Object.values(byTheme)),
      ];
      // With a scenario the router sets the scenario's city, else the preset's.
      return scenarios.length > 0
        ? scenarios.map((scenario) => SCREENSHOT_SCENARIOS[scenario].place)
        : [
            placeOfPreset(
              (presets[shot.screen as keyof typeof presets] as Record<string, never>)[shot.seed]
            ),
          ];
    };
    const wrong = parseShots(SHOTS).flatMap((shot) => {
      const expected = shot.screen === "qibla" ? SCREENSHOT_PLACE.MADINAH : SCREENSHOT_PLACE.MAKKAH;
      return reached(shot)
        .filter((place: ScreenshotPlace) => place !== expected)
        .map((place: ScreenshotPlace) => `${shot.id}: ${place}, not ${expected}`);
    });
    expect(wrong).toEqual([]);
  });
});
