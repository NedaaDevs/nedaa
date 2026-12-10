import { QADA_PRESET } from "@/constants/Screenshot";
import { SCREENSHOT_NOW_MS, pinScreenshotMoment } from "@/screenshot-mode/clock";
import { getPreset } from "@/screenshot-mode/presets";
import { useQadaStore } from "@/stores/qada";

jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
jest.mock("@/utils/qadaNotificationScheduler", () => ({
  scheduleQadaNotifications: jest.fn(async () => {}),
  cancelAllQadaNotifications: jest.fn(async () => {}),
}));
jest.mock("@/localization/i18n", () => ({ __esModule: true, default: { t: (k: string) => k } }));
jest.mock("@/stores/notification", () => ({
  useNotificationStore: { getState: () => ({ settings: { enabled: false } }) },
}));
jest.mock("@/stores/customSounds", () => ({ useCustomSoundsStore: { getState: () => ({}) } }));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// A shot dated in another year than its own clock reads as stale demo data.
it("dates the seeded batches in the weeks before the screenshot moment", () => {
  useQadaStore.getState().seedScreenshotState({ fajr: 3, dhuhr: 2, asr: 4, maghrib: 1, isha: 2 });

  const dates = useQadaStore
    .getState()
    .pendingEntries.map(({ created_at }) => Date.parse(created_at));
  const year = new Date(SCREENSHOT_NOW_MS).getUTCFullYear();

  expect(dates).toHaveLength(5);
  for (const date of dates) {
    expect(new Date(date).getUTCFullYear()).toBe(year);
    expect(date).toBeLessThan(SCREENSHOT_NOW_MS);
  }
});

// A scenario shot sets its own day; the history leads up to it.
it("dates the seeded batches before the shot's own moment", () => {
  const moment = Date.UTC(2027, 1, 28, 15);
  pinScreenshotMoment(moment);
  useQadaStore.getState().seedScreenshotState({ fajr: 3, dhuhr: 2, asr: 4, maghrib: 1, isha: 2 });
  pinScreenshotMoment(SCREENSHOT_NOW_MS);

  const newest = Math.max(
    ...useQadaStore.getState().pendingEntries.map(({ created_at }) => Date.parse(created_at))
  );
  expect(newest).toBe(moment - 86_400_000);
});

it("seeds named batches with the days already made up", () => {
  const seed = getPreset("qada", QADA_PRESET.BATCHES_4_3_2_DONE_5);
  if (seed === null) throw new Error("missing preset");
  useQadaStore.getState().seedScreenshotState(seed);

  const state = useQadaStore.getState();
  expect(state.pendingEntries.map(({ count }) => count)).toEqual([4, 3, 2]);
  expect(state.totalMissed).toBe(9);
  expect(state.totalCompleted).toBe(5);
  expect(state.totalOriginal).toBe(14);
});

it("keeps the per-prayer preset as it was", () => {
  const seed = getPreset("qada", QADA_PRESET.MISSED_3_2_4_1_2);
  if (seed === null) throw new Error("missing preset");
  useQadaStore.getState().seedScreenshotState(seed);

  const state = useQadaStore.getState();
  expect(state.pendingEntries.map(({ count }) => count)).toEqual([3, 2, 4, 1, 2]);
  expect(state.totalCompleted).toBe(7);
});
