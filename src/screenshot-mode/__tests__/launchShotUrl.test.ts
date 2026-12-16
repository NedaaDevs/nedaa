import { Platform } from "react-native";

import { APP_SCHEME } from "@/constants/App";
import { SCREENSHOT_LAUNCH_ARGUMENT } from "@/constants/Screenshot";
import { launchShotUrl } from "@/screenshot-mode/launchShotUrl";

const mockSettings = new Map<string, unknown>();
jest.mock("react-native/Libraries/Settings/Settings", () => ({
  __esModule: true,
  default: { get: (key: string) => mockSettings.get(key) },
}));

describe("launchShotUrl", () => {
  const url = `${APP_SCHEME}://screenshot/qibla?locale=ur&seed=x&shot=t`;

  afterEach(() => mockSettings.clear());

  it("reads the shot iOS was launched with", () => {
    Platform.OS = "ios";
    mockSettings.set(SCREENSHOT_LAUNCH_ARGUMENT, url);
    expect(launchShotUrl()).toBe(url);
  });

  it("returns null when iOS was launched without one", () => {
    Platform.OS = "ios";
    expect(launchShotUrl()).toBeNull();
  });

  it("returns null on Android, where the shot arrives as an intent", () => {
    Platform.OS = "android";
    mockSettings.set(SCREENSHOT_LAUNCH_ARGUMENT, url);
    expect(launchShotUrl()).toBeNull();
  });
});
