import { CHALLENGE_DIFFICULTY } from "expo-alarm";

import { RELIABLE_ALARMS_PRESET } from "@/constants/Screenshot";
import { DHIKR_TASK_ROWS } from "@/constants/DhikrTask";
import { WAKE_TASK_ID } from "@/constants/WakeTask";
import { getPreset } from "@/screenshot-mode/presets";
import { pinScreenshotDraw, screenshotTaskRng } from "@/screenshot-mode/screenshotTaskRng";
import { drawDhikrRound } from "@/utils/dhikrTask";
import { startMathBoard } from "@/utils/mathBoard";

// The router pins the draw before it opens the alarm, so the board finds it
// on its first render, before the shot itself settles.
const open = (seed: string) =>
  pinScreenshotDraw("alarm-challenge", getPreset("alarm-challenge", seed));

const pinned = () => {
  const rng = screenshotTaskRng();
  if (rng === null) throw new Error("no pinned draw");
  return rng;
};

describe("screenshotTaskRng", () => {
  it("draws the same dhikr and card order each time the pinned preset opens", () => {
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED);
    const first = drawDhikrRound(DHIKR_TASK_ROWS, [], pinned());
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED);
    expect(drawDhikrRound(DHIKR_TASK_ROWS, [], pinned())).toEqual(first);
  });

  it("asks the same sum each time the math preset opens", () => {
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_MATH);
    const first = startMathBoard(CHALLENGE_DIFFICULTY.EASY, pinned());
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_MATH);
    expect(startMathBoard(CHALLENGE_DIFFICULTY.EASY, pinned())).toEqual(first);
  });

  it("sets the math preset's alarm on the math task", () => {
    const seed = getPreset("alarm-challenge", RELIABLE_ALARMS_PRESET.FAJR_RINGING_MATH);
    expect(seed?.task.id).toBe(WAKE_TASK_ID.MATH);
    expect(seed?.drawSeed).toBeDefined();
  });

  it("leaves the draw random for the unpinned preset", () => {
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED);
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING);
    expect(screenshotTaskRng()).toBeNull();
  });

  it("leaves the draw random on a screen with no alarm", () => {
    open(RELIABLE_ALARMS_PRESET.FAJR_RINGING_PINNED);
    pinScreenshotDraw("qibla", { drawSeed: 1 });
    expect(screenshotTaskRng()).toBeNull();
  });
});
