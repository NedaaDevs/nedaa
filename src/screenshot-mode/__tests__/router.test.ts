import { APP_SCHEME } from "@/constants/App";
import { recordApplied } from "@/screenshot-mode/__tests__/fixtures/recordApplied";
import { installScreenshotRouter } from "@/screenshot-mode/router";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useScreenshotStore } from "@/stores/screenshotStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";

const mockUrl = `${APP_SCHEME}://screenshot/qibla?locale=en&seed=istanbul-pointing-141&shot=t-1`;

jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));
jest.mock("@/screenshot-mode/launchShotUrl", () => ({ launchShotUrl: () => mockUrl }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("expo-linking", () => ({
  getInitialURL: jest.fn(),
  addEventListener: () => ({ remove: jest.fn() }),
}));

// The shot loads its city's day first; here only that a day is there counts.
const loadDay = async () => {
  usePrayerTimesStore.setState({ todayTimings: { date: 20260513 } as DayPrayerTimes });
  recordApplied();
  return true;
};

beforeEach(() => {
  jest.useFakeTimers();
  usePrayerTimesStore.setState({ todayTimings: null, loadPrayerTimesAtCurrentPlace: loadDay });
});
afterEach(() => {
  jest.useRealTimers();
  useScreenshotStore.getState().reset();
});

// The root layout can mount again while the app starts; each mount opens the
// launch shot again, and only the last one may settle it.
describe("installScreenshotRouter", () => {
  it("settles the shot once, after the last time it was opened", async () => {
    installScreenshotRouter();
    await jest.advanceTimersByTimeAsync(600);
    installScreenshotRouter();
    await jest.advanceTimersByTimeAsync(600);

    expect(useScreenshotStore.getState().screen).toBeNull();

    await jest.advanceTimersByTimeAsync(400);
    expect(useScreenshotStore.getState().screen).toBe("qibla");
  });
});
