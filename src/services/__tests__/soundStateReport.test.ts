import {
  canScheduleExactAlarms,
  isBatteryOptimizationExempt,
  isNativeModuleAvailable,
} from "expo-alarm";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { ExpoDiagnosticsModule } from "../../../modules/expo-diagnostics/src";
import { PRAYER_ID } from "@/constants/Prayer";
import { DEFAULT_ATHAN_SOUND, type IqamaSoundKey } from "@/constants/sounds";
import { PlatformType } from "@/enums/app";
import { AUDIO_STREAM } from "@/enums/notifications";
import { describeSoundState, SOUND_STATE_REPORT_SECTION } from "@/services/soundStateReport";
import { useNotificationStore } from "@/stores/notification";
import { AppLogger } from "@/utils/appLogger";

jest.mock("expo-alarm", () => ({
  canScheduleExactAlarms: jest.fn(),
  isBatteryOptimizationExempt: jest.fn(),
  isNativeModuleAvailable: jest.fn(),
}));
jest.mock("expo-notifications", () => ({
  ...jest.requireActual("expo-notifications"),
  getNotificationChannelsAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
}));
jest.mock("../../../modules/expo-diagnostics/src", () => ({
  ExpoDiagnosticsModule: { readSoundState: jest.fn() },
}));
jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log, registerReportSection: jest.fn() } };
});
jest.mock("@/stores/notification", () => ({ useNotificationStore: { getState: jest.fn() } }));

// Registered at import; read before any test can clear the mock.
const registered = jest
  .mocked(AppLogger.registerReportSection)
  .mock.calls.find(([name]) => name === SOUND_STATE_REPORT_SECTION)?.[1];

const channels = Notifications.getNotificationChannelsAsync as unknown as jest.Mock;
const permission = Notifications.getPermissionsAsync as unknown as jest.Mock;
const soundState = jest.mocked(ExpoDiagnosticsModule.readSoundState);

const IQAMA_SOUND = "iqama1" satisfies IqamaSoundKey;

const type = (enabled: boolean, sound: string) => ({ enabled, sound, vibration: true });

const storeWith = (overrides: object = {}) =>
  (useNotificationStore.getState as jest.Mock).mockReturnValue({
    settings: {
      enabled: true,
      defaults: {
        prayer: type(true, DEFAULT_ATHAN_SOUND),
        iqama: type(true, IQAMA_SOUND),
      },
      overrides,
    },
    fullAthanPlayback: false,
    athanAudioStream: AUDIO_STREAM.MEDIA,
    fullIqamaPlayback: true,
    iqamaAudioStream: AUDIO_STREAM.RINGER,
  });

beforeEach(() => {
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  storeWith();
  jest.mocked(isNativeModuleAvailable).mockReturnValue(true);
  jest.mocked(canScheduleExactAlarms).mockReturnValue(true);
  jest.mocked(isBatteryOptimizationExempt).mockReturnValue(false);
  permission.mockResolvedValue({ status: "granted" });
  channels.mockResolvedValue([
    {
      id: "prayer_isha_makkahAthan1_v3_sound_vib",
      importance: Notifications.AndroidImportance.NONE,
      sound: "custom",
    },
    {
      id: "prayer_fajr_makkahAthan1_v3_sound_vib",
      importance: Notifications.AndroidImportance.HIGH,
      sound: null,
    },
  ]);
  soundState.mockReturnValue({
    ringer: "vibrate",
    doNotDisturb: "priority",
    notificationVolume: { level: 0, max: 7 },
    ringVolume: { level: 2, max: 7 },
    mediaVolume: { level: 9, max: 15 },
    backgroundRestricted: true,
  });
});

describe("the sound-state section", () => {
  it("is part of the report", () => {
    expect(registered).toBe(describeSoundState);
  });

  it("says how the athan plays and which sound each prayer has", async () => {
    storeWith({
      [PRAYER_ID.FAJR]: { prayer: { enabled: false } },
      [PRAYER_ID.ISHA]: { prayer: { sound: "silent" } },
    });

    const text = await describeSoundState();

    expect(text).toContain(
      `notifications=on fullAthan=off(${AUDIO_STREAM.MEDIA}) fullIqama=on(${AUDIO_STREAM.RINGER})`
    );
    expect(text).toContain(`${PRAYER_ID.FAJR}=off ${PRAYER_ID.DHUHR}=${DEFAULT_ATHAN_SOUND}`);
    expect(text).toContain(`${PRAYER_ID.ISHA}=silent`);
  });

  it("says which iqama sound each prayer has, apart from the athan", async () => {
    storeWith({ [PRAYER_ID.FAJR]: { iqama: { enabled: false } } });

    const text = await describeSoundState();

    expect(text).toContain(`prayer: ${PRAYER_ID.FAJR}=${DEFAULT_ATHAN_SOUND}`);
    expect(text).toContain(`iqama: ${PRAYER_ID.FAJR}=off ${PRAYER_ID.DHUHR}=${IQAMA_SOUND}`);
  });

  it("gives the phone's ringer, Do Not Disturb, volumes and limits", async () => {
    const text = await describeSoundState();

    expect(text).toContain("ringer=vibrate doNotDisturb=priority");
    expect(text).toContain("volume: notification=0/7 ring=2/7 media=9/15");
    expect(text).toContain("backgroundRestricted=true");
    expect(text).toContain("permission=granted");
    expect(text).toContain("exactAlarms=true batteryExempt=false");
  });

  // Android keeps a mute the person sets on a channel; only the channel list shows it.
  it("names each channel's importance and whether it has a sound", async () => {
    const text = await describeSoundState();

    expect(text).toContain("prayer_isha_makkahAthan1_v3_sound_vib: NONE sound=custom");
    expect(text).toContain("prayer_fajr_makkahAthan1_v3_sound_vib: HIGH sound=none");
  });

  it("keeps the other lines when one read fails", async () => {
    channels.mockRejectedValue(new Error("binder died"));
    soundState.mockImplementation(() => {
      throw new Error("no audio service");
    });

    const text = await describeSoundState();

    expect(text).toContain("phone: read failed: no audio service");
    expect(text).toContain("channels: read failed: binder died");
    expect(text).toContain("exactAlarms=true batteryExempt=false");
    expect(text).toContain("fullAthan=off");
    expect(text).toContain("permission=granted");
  });

  it("says so when the build has no native reader", async () => {
    soundState.mockReturnValue(null);

    const text = await describeSoundState();

    expect(text).toContain("phone: not readable in this build");
    expect(text).toContain("exactAlarms=true batteryExempt=false");
  });

  it("does not report a missing alarm module as a refused grant", async () => {
    jest.mocked(isNativeModuleAvailable).mockReturnValue(false);

    const text = await describeSoundState();

    expect(text).toContain("alarm grants: not readable in this build");
    expect(text).not.toContain("exactAlarms");
  });

  it("gives iOS its alert and sound grants, and no Android line", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    permission.mockResolvedValue({
      status: "granted",
      ios: { allowsSound: false, allowsAlert: true },
    });

    const text = await describeSoundState();

    expect(text).toContain("permission=granted sound=false alert=true");
    expect(text).not.toContain("exactAlarms");
    expect(text).not.toContain("channels");
    expect(text).not.toContain("phone:");
  });
});
