import { QIBLA_PRESET, STATIC_SCREENSHOT_SCREENS } from "@/constants/Screenshot";
import { presets, getPreset } from "@/screenshot-mode/presets";
import { ALIGNED_ENTER_THRESHOLD, angleDifference, calculateQiblaDirection } from "@/utils/compass";

describe("preset registry", () => {
  test("prayer-times has the makkah-dhuhr-1h33m preset", () => {
    const preset = getPreset("prayer-times", "makkah-dhuhr-1h33m");
    expect(preset).not.toBeNull();
    expect(preset?.location.city).toBe("Makkah");
  });

  test("the Madinah Qibla preset is held on the bearing, so the dial reads aligned", () => {
    const preset = getPreset("qibla", QIBLA_PRESET.MADINAH_ALIGNED_176);
    expect(preset).not.toBeNull();
    const bearing = calculateQiblaDirection(preset?.lat ?? 0, preset?.lng ?? 0);
    expect(Math.abs(angleDifference(preset?.heading ?? 0, bearing))).toBeLessThan(
      ALIGNED_ENTER_THRESHOLD
    );
    expect(Math.round(bearing)).toBe(preset?.qiblaBearing);
  });

  test("getPreset returns null for unknown seed", () => {
    expect(getPreset("prayer-times", "no-such-seed")).toBeNull();
  });

  test("every preset zod-validates at module load", () => {
    expect(Object.keys(presets["prayer-times"]).length).toBeGreaterThan(0);
  });

  test("tools has the navigate-only default preset", () => {
    expect(getPreset("tools", "default")).toEqual({ focus: "overview" });
  });

  test("umrah seeds a mid-journey position (2 of 4 stages)", () => {
    const preset = getPreset("umrah", "sai-2-of-4");
    expect(preset).toEqual({ stageIndex: 2, stepIndex: 1 });
  });

  test("quran-listening pauses a surah partway through", () => {
    const preset = getPreset("quran-listening", "al-kahf-paused");
    expect(preset).not.toBeNull();
    expect(preset?.pausedAtSeconds).toBeGreaterThan(0);
    expect(preset?.pausedAtSeconds).toBeLessThan(preset?.totalSeconds ?? 0);
  });

  test.each([
    ["morning-finished", "morning"],
    ["evening-finished", "evening"],
  ] as const)("athkar %s marks every dhikr of the %s done", (seed, period) => {
    const preset = getPreset("athkar", seed);
    expect(preset?.period).toBe(period);
    expect(preset?.progress.completed).toBe(preset?.progress.total);
    expect(preset?.first).toBeUndefined();
    expect(preset?.counted).toBeUndefined();
  });

  test("hijri-calendar has the navigate-only default preset", () => {
    expect(getPreset("hijri-calendar", "default")).toEqual({});
  });

  test.each(STATIC_SCREENSHOT_SCREENS)("%s has the navigate-only default preset", (screen) => {
    expect(getPreset(screen, "default")).toEqual({});
  });
});
