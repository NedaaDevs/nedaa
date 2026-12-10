import { installScreenshotRouter } from "@/screenshot-mode/router";
import { useScreenshotStore } from "@/stores/screenshotStore";

const URL = "myapp://screenshot/qibla?locale=en&seed=istanbul-pointing-141&shot=t-1";

jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));
jest.mock("@/screenshot-mode/launchShotUrl", () => ({ launchShotUrl: () => URL }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("expo-linking", () => ({
  getInitialURL: jest.fn(),
  addEventListener: () => ({ remove: jest.fn() }),
}));

beforeEach(() => jest.useFakeTimers());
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
