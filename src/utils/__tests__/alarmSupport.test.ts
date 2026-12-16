import { readFileSync } from "fs";
import { join } from "path";
import { Platform } from "react-native";

import { ALARMKIT_MIN_IOS } from "@/constants/Alarm";
import { PlatformType } from "@/enums/app";
import { phoneSupportsAlarms } from "@/utils/alarmSupport";

let mockHasModule = true;
jest.mock("expo-alarm", () => ({
  isNativeModuleAvailable: () => mockHasModule,
  isAlarmKitAvailable: jest.fn(),
}));

const phone = (os: typeof Platform.OS, version: string | number) => {
  jest.replaceProperty(Platform, "OS", os);
  Object.defineProperty(Platform, "Version", { configurable: true, get: () => version });
};
const originalVersion = Platform.Version;

beforeEach(() => {
  mockHasModule = true;
});
afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(Platform, "Version", { configurable: true, get: () => originalVersion });
});

describe("phoneSupportsAlarms", () => {
  it.each<[string, boolean]>([
    ["16.4", false],
    ["18.5", false],
    ["26", false],
    ["26.0.1", false],
    ["26.1", true],
    ["26.1.2", true],
    ["26.10", true],
    ["27", true],
    ["27.0", true],
  ])("on iOS %s is %s", (version, supported) => {
    phone(PlatformType.IOS, version);
    expect(phoneSupportsAlarms()).toBe(supported);
  });

  it("is false on iOS when the build has no alarm module", () => {
    mockHasModule = false;
    phone(PlatformType.IOS, "26.1");
    expect(phoneSupportsAlarms()).toBe(false);
  });

  it("is true on Android, which runs its own alarms", () => {
    // An API level below the iOS floor's number, so no version check passes it.
    phone(PlatformType.ANDROID, 24);
    expect(phoneSupportsAlarms()).toBe(true);
  });

  it("uses the iOS floor the native module checks", () => {
    const swift = readFileSync(
      join(process.cwd(), "modules/expo-alarm/ios/ExpoAlarmModule.swift"),
      "utf8"
    );
    const check =
      /AsyncFunction\("isAlarmKitAvailable"\)(?:(?!Function\()[\s\S])*?#available\(iOS (\d+)\.(\d+)/.exec(
        swift
      );
    expect(check).not.toBeNull();
    expect(check?.slice(1).map(Number)).toEqual([ALARMKIT_MIN_IOS.major, ALARMKIT_MIN_IOS.minor]);
  });
});
