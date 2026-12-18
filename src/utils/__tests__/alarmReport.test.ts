import * as ExpoAlarm from "expo-alarm";
import * as Clipboard from "expo-clipboard";
import { Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import {
  copyAlarmReport,
  describeAlarmPermissions,
  getAlarmDiagnosticReport,
} from "@/utils/alarmReport";

jest.mock("expo-alarm", () => ({
  isNativeModuleAvailable: jest.fn(),
  getAuthorizationStatus: jest.fn(),
  areLiveActivitiesEnabled: jest.fn(),
  canScheduleExactAlarms: jest.fn(),
  isBatteryOptimizationExempt: jest.fn(),
  canUseFullScreenIntent: jest.fn(),
  getScheduledAlarmIds: jest.fn(),
  getNextAlarmTime: jest.fn(),
  getPendingChallenge: jest.fn(),
  getPersistentLog: jest.fn(),
  getNativeLogs: jest.fn(),
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));
jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn(), getLogText: jest.fn() };
  return { AppLogger: { create: () => log, registerReportSection: jest.fn() } };
});

const { AppLogger } = jest.requireMock("@/utils/appLogger");
const log = AppLogger.create();
// Registered once at import; read before beforeEach clears the mock's calls.
const nativeSection = (
  AppLogger.registerReportSection.mock.calls as [string, () => Promise<string>][]
).find(([name]) => name === "alarm-native")?.[1];
const ALARM_TITLE = "Fajr with mum in Makkah";

const setPlatform = (os: string) => Object.defineProperty(Platform, "OS", { get: () => os });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(ExpoAlarm.isNativeModuleAvailable).mockReturnValue(true);
  jest.mocked(ExpoAlarm.getAuthorizationStatus).mockResolvedValue("authorized" as never);
  jest.mocked(ExpoAlarm.areLiveActivitiesEnabled).mockResolvedValue(false);
  jest.mocked(ExpoAlarm.canScheduleExactAlarms).mockReturnValue(true);
  jest.mocked(ExpoAlarm.isBatteryOptimizationExempt).mockReturnValue(false);
  jest.mocked(ExpoAlarm.canUseFullScreenIntent).mockReturnValue(true);
  jest.mocked(ExpoAlarm.getScheduledAlarmIds).mockResolvedValue(["a1"]);
  jest.mocked(ExpoAlarm.getNextAlarmTime).mockReturnValue(null as never);
  jest.mocked(ExpoAlarm.getPendingChallenge).mockResolvedValue({
    alarmId: "a1",
    alarmType: "fajr",
    title: ALARM_TITLE,
    timestamp: 0,
  } as never);
  jest.mocked(ExpoAlarm.getPersistentLog).mockReturnValue("");
  jest.mocked(ExpoAlarm.getNativeLogs).mockResolvedValue([]);
  log.getLogText.mockResolvedValue("");
});

describe("describeAlarmPermissions", () => {
  it("gives the grant and Live Activities on iOS", async () => {
    setPlatform(PlatformType.IOS);

    await expect(describeAlarmPermissions()).resolves.toEqual([
      "Authorization: authorized",
      "Live Activities: off",
    ]);
  });

  it("gives exact alarms, battery and full screen on Android", async () => {
    setPlatform(PlatformType.ANDROID);

    await expect(describeAlarmPermissions()).resolves.toEqual([
      "Authorization: authorized",
      "Exact Alarms: true",
      "Battery Exempt: false",
      "Full Screen: true",
    ]);
  });

  // Every grant reads as a refusal without the module.
  it("names a build without the alarm module", async () => {
    jest.mocked(ExpoAlarm.isNativeModuleAvailable).mockReturnValue(false);

    await expect(describeAlarmPermissions()).resolves.toEqual(["Alarm module: not in this build"]);
    expect(ExpoAlarm.getAuthorizationStatus).not.toHaveBeenCalled();
  });
});

describe("getAlarmDiagnosticReport", () => {
  it("keeps the pending challenge's title out", async () => {
    setPlatform(PlatformType.IOS);

    const report = await getAlarmDiagnosticReport();

    expect(report).toContain("Alarm ID: a1");
    expect(report).toContain("Type: fajr");
    expect(report).not.toContain(ALARM_TITLE);
    expect(report).not.toMatch(/title/i);
  });

  it("masks a path in a failed read and keeps the other sections", async () => {
    jest
      .mocked(ExpoAlarm.getScheduledAlarmIds)
      .mockRejectedValue(new Error("no file /var/mobile/Containers/alarms.json"));

    const report = await getAlarmDiagnosticReport();

    expect(report).toMatch(/--- Scheduled Alarms \(error: Error ".*"\) ---/);
    expect(report).not.toMatch(/var\/mobile|alarms\.json/);
    expect(report).toContain("--- Pending Challenge ---");
  });
});

describe("copyAlarmReport", () => {
  it("logs a failed copy with the path masked, and not to the console", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    jest
      .mocked(Clipboard.setStringAsync)
      .mockRejectedValue(new Error("denied at /var/mobile/Containers/notes.txt"));

    await expect(copyAlarmReport()).resolves.toBe(false);

    expect(consoleError).not.toHaveBeenCalled();
    expect(log.e).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.e.mock.calls)).not.toMatch(/var\/mobile|notes\.txt/);
    consoleError.mockRestore();
  });
});

describe("alarm-native report section", () => {
  // A dated native line, about as long as the longest the alarm module writes.
  const nativeLine = (n: number) =>
    `[2026-12-17 04:31:07.123][OBS] State 1a2b3c4d scheduled->alerting #${n}`.padEnd(120, ".");
  const nativeLog = (lines: number) =>
    Array.from({ length: lines }, (_, i) => nativeLine(i)).join("\n");

  // The native log holds at most 500 lines, so the whole file reaches a report.
  it("keeps the whole native log at its 500-line limit", async () => {
    const text = nativeLog(500);
    jest.mocked(ExpoAlarm.getPersistentLog).mockReturnValue(text);

    await expect(nativeSection?.()).resolves.toBe(text);
  });

  it("starts a trimmed tail at a whole line", async () => {
    jest.mocked(ExpoAlarm.getPersistentLog).mockReturnValue(nativeLog(2000));

    const section = (await nativeSection?.()) ?? "";
    const [marker, first, ...rest] = section.split("\n");

    expect(marker).toBe("…[earlier entries trimmed]");
    expect(first).toMatch(/^\[2026-12-17 /);
    expect(first).toHaveLength(120);
    expect(rest.at(-1)).toBe(nativeLine(1999));
  });

  it("names an empty native log", async () => {
    await expect(nativeSection?.()).resolves.toBe("(empty)");
  });
});
