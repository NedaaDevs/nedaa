import { presets } from "@/screenshot-mode/presets";

import { SHOTS, parseShots } from "../../../../scripts/screenshots/shots";

// The capture scripts run under Bun, which cannot load the app's presets.
describe("the capture scripts' shot file", () => {
  it("opens only seeds the app has", () => {
    const missing = parseShots(SHOTS).filter((shot) => !(shot.seed in presets[shot.screen]));
    expect(missing.map((shot) => `${shot.screen}/${shot.seed}`)).toEqual([]);
  });
});
