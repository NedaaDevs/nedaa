import { RELIABLE_ALARMS_PRESET } from "@/constants/Screenshot";
import { DHIKR_TASK_ROWS } from "@/constants/DhikrTask";
import { getPreset } from "@/screenshot-mode/presets";
import { pinScreenshotDhikr, screenshotDhikrRng } from "@/screenshot-mode/screenshotDhikrRng";
import { drawDhikrRound } from "@/utils/dhikrTask";

// The router pins the draw before it opens the alarm, so the board finds it
// on its first render, before the shot itself settles.
const open = (seed: string) =>
  pinScreenshotDhikr("alarm-challenge", getPreset("alarm-challenge", seed));

const firstRound = () => {
  const rng = screenshotDhikrRng();
  if (rng === null) throw new Error("no pinned draw");
  return drawDhikrRound(DHIKR_TASK_ROWS, [], rng);
};

describe("screenshotDhikrRng", () => {
  it("draws the same dhikr and card order each time the pinned preset opens", () => {
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED);
    const first = firstRound();
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED);
    expect(firstRound()).toEqual(first);
  });

  it("leaves the draw random for the unpinned preset", () => {
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED);
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING);
    expect(screenshotDhikrRng()).toBeNull();
  });

  it("leaves the draw random on a screen with no alarm", () => {
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED);
    pinScreenshotDhikr("qibla", { dhikrSeed: 1 });
    expect(screenshotDhikrRng()).toBeNull();
  });
});
