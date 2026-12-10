import { renderHook } from "@testing-library/react-native";

import { ALARM_TYPE } from "@/constants/Alarm";
import { ScheduledAlarmType } from "@/enums/alarm";
import { isAlarmHandled, markAlarmHandled } from "@/hooks/useAlarmDeepLink";
import { useAlarmPrayer } from "@/hooks/useAlarmPrayer";
import { getPreset } from "@/screenshot-mode/presets";
import { clearRingingAlarm, seedRingingAlarm } from "@/screenshot-mode/seedRingingAlarm";
import { useAlarmStore } from "@/stores/alarm";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { isAlarmDue } from "@/utils/alarmDue";
import * as ExpoAlarm from "expo-alarm";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("expo-alarm", () => ({
  ...jest.requireActual("expo-alarm"),
  stopAllAlarmEffects: jest.fn(() => true),
}));
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));

const NOW = Date.UTC(2026, 11, 9, 8);
const seed = getPreset("reliable-alarms", "fajr-ringing");

if (seed === null) throw new Error("the ringing preset is missing");

// The alarm route opens only for an alarm that is ringing; anything else redirects home.
it("leaves a Fajr alarm the alarm route treats as ringing", () => {
  const alarmId = seedRingingAlarm(seed, NOW);
  const record = useAlarmStore.getState().scheduledAlarms[alarmId];

  expect(record.alarmType).toBe(ScheduledAlarmType.FAJR);
  expect(isAlarmDue({ alarmId, record, pendingAlarmId: null, now: NOW })).toBe(true);
});

// The live clock runs on a simulator; the screen must show the seeded Fajr instead.
it("shows the seeded Fajr time, not the device clock", async () => {
  const alarmId = seedRingingAlarm(seed, NOW);

  const { result, unmount } = await renderHook(() =>
    useAlarmPrayer(alarmId, ScheduledAlarmType.FAJR)
  );

  expect(result.current.moment?.time.getTime()).toBe(seed.ringsAt);
  expect(result.current.moment?.timezone).toBe(seed.timezone);
  await unmount();
});

// The challenge shot opens the task the alarm asks for, so the alarm must ask for one.
it("gives the Fajr alarm the seeded task", () => {
  seedRingingAlarm(seed, NOW);

  expect(useAlarmSettingsStore.getState()[ALARM_TYPE.FAJR].tasks).toEqual([seed.task]);
});

// A later shot must not open on the alarm an earlier shot left.
it("silences the seeded alarm for the next shot", () => {
  const alarmId = seedRingingAlarm(seed, NOW);
  useAlarmStore.setState((state) => ({
    scheduledAlarms: { ...state.scheduledAlarms, other: { ...state.scheduledAlarms[alarmId] } },
  }));

  clearRingingAlarm();

  expect(useAlarmStore.getState().scheduledAlarms[alarmId]).toBeUndefined();
  expect(useAlarmStore.getState().scheduledAlarms.other).toBeDefined();
});

// The alarm screen sends a handled alarm home; a later shot reuses the id.
it("opens again after an earlier shot stopped the alarm", () => {
  markAlarmHandled(seedRingingAlarm(seed, NOW));

  const alarmId = seedRingingAlarm(seed, NOW);

  expect(isAlarmHandled(alarmId)).toBe(false);
});

// The iOS alarm screen starts a looping sound it does not stop on leaving.
it("stops the seeded alarm's sound for the next shot, and only when one rang", () => {
  const stop = jest.mocked(ExpoAlarm.stopAllAlarmEffects);
  stop.mockClear();
  seedRingingAlarm(seed, NOW);

  clearRingingAlarm();
  clearRingingAlarm();

  expect(stop).toHaveBeenCalledTimes(1);
});
