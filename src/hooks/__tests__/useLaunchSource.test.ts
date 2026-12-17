import { Linking, Platform } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

import { APP_SCHEME } from "@/constants/App";
import { LAUNCH_READ, LOG_EVENT } from "@/constants/LogEvents";
import { AppLogger } from "@/utils/appLogger";
import { useLaunchSource } from "@/hooks/useLaunchSource";
import { ALARM_SCREEN_PATH, ALARM_SETTINGS_ROUTE, ALARM_TYPE } from "@/constants/Alarm";
import { MINUTE_MS } from "@/constants/AudioPlayer";
import { NATIVE_READ_TIMEOUT_MS } from "@/constants/Onboarding";
import { ScheduledAlarmType } from "@/enums/alarm";
import { PlatformType } from "@/enums/app";
import { useAlarmStore, type ScheduledAlarm } from "@/stores/alarm";
import { generateDeterministicUUID, getQuietKey } from "@/utils/alarmId";

const LAUNCH_TAP_ID = "launch-tap";
const LAUNCH_TAP = { notification: { request: { identifier: LAUNCH_TAP_ID } } };
const ALARM_ID = "alarm-1";
const link = (path: string) => `${APP_SCHEME}:/${path}?alarmId=${ALARM_ID}`;
const ALARM_URL = link(ALARM_SCREEN_PATH.RING);
const ALARM_COMPLETE_URL = link(ALARM_SCREEN_PATH.COMPLETE);
/** A route that names alarms but is not an alarm screen. */
const OTHER_URL = link(`/${ALARM_SETTINGS_ROUTE}`);
/** A row the Android overlay leaves after a snooze. */
const SNOOZED = {
  id: 1,
  originalAlarmId: ALARM_ID,
  snoozeAlarmId: `${ALARM_ID}-snooze`,
  alarmType: ALARM_TYPE.FAJR,
  title: ALARM_TYPE.FAJR,
  snoozeCount: 1,
  snoozeEndTime: 0,
};
const scheduled = (alarm: Partial<ScheduledAlarm>): ScheduledAlarm => ({
  alarmId: ALARM_ID,
  alarmType: ScheduledAlarmType.FAJR,
  title: ALARM_TYPE.FAJR,
  triggerTime: Date.now() + MINUTE_MS,
  liveActivityId: null,
  snoozeCount: 0,
  ...alarm,
});
const schedule = (alarm: ScheduledAlarm) =>
  useAlarmStore.setState({ scheduledAlarms: { [alarm.alarmId]: alarm } });

let mockLastResponse: unknown = null;
jest.mock("expo-notifications", () => ({
  getLastNotificationResponse: () => mockLastResponse,
}));

const mockSnoozeQueue = jest.fn(async (): Promise<unknown[]> => []);
const mockPendingChallenge = jest.fn();
const mockCompletedQueue = jest.fn();
jest.mock("expo-alarm", () => ({
  ...jest.requireActual("expo-alarm"),
  getSnoozeQueue: () => mockSnoozeQueue(),
  getPendingChallenge: () => mockPendingChallenge(),
  getCompletedQueue: () => mockCompletedQueue(),
}));

/** A launch URL the test hands over when it chooses. */
const initialUrl = () => {
  let resolve: (url: string | null) => void = () => undefined;
  const pending = new Promise<string | null>((done) => {
    resolve = done;
  });
  jest.spyOn(Linking, "getInitialURL").mockReturnValue(pending);
  return (url: string | null) => act(async () => resolve(url));
};

/** Stored alarms not yet read; the result ends the read. */
const unreadAlarms = () => {
  let finish: () => void = () => undefined;
  jest.spyOn(useAlarmStore.persist, "hasHydrated").mockReturnValue(false);
  jest.spyOn(useAlarmStore.persist, "onFinishHydration").mockImplementation((listener) => {
    finish = () => listener(useAlarmStore.getState());
    return () => undefined;
  });
  return () => act(async () => finish());
};

beforeEach(() => {
  mockLastResponse = null;
  mockSnoozeQueue.mockReset().mockResolvedValue([]);
  mockPendingChallenge.mockReset();
  mockCompletedQueue.mockReset();
  useAlarmStore.setState({ scheduledAlarms: {} });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("useLaunchSource", () => {
  it("is not ready until the launch URL is read", async () => {
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());
    expect(result.current.ready).toBe(false);

    await answer(null);

    expect(result.current).toEqual({ ready: true, launchedByAlert: false, fromIcon: true });
  });

  it("a launch from a tapped notification counts as an alert launch", async () => {
    mockLastResponse = LAUNCH_TAP;
    const answer = initialUrl();
    const { result, rerender } = await renderHook(() => useLaunchSource());
    // useNotificationResponses clears the tap once it handles it.
    mockLastResponse = null;
    await rerender({});

    await answer(null);

    expect(result.current).toEqual({ ready: true, launchedByAlert: true, fromIcon: false });
  });

  it("an alarm deep link counts as an alert launch", async () => {
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await answer(ALARM_URL);

    expect(result.current).toEqual({ ready: true, launchedByAlert: true, fromIcon: false });
  });

  it("an alarm-complete link counts as an alert launch", async () => {
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await answer(ALARM_COMPLETE_URL);

    expect(result.current.launchedByAlert).toBe(true);
  });

  it("another link is a normal launch", async () => {
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await answer(OTHER_URL);

    expect(result.current).toEqual({ ready: true, launchedByAlert: false, fromIcon: false });
  });

  it("a failed URL read is a normal launch", async () => {
    jest.spyOn(Linking, "getInitialURL").mockRejectedValue(new Error("no url"));
    const { result } = await renderHook(() => useLaunchSource());

    await act(async () => undefined);

    expect(result.current).toEqual({ ready: true, launchedByAlert: false, fromIcon: false });
  });

  it("a URL read with no answer stops holding the first frame", async () => {
    jest.useFakeTimers();
    initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await act(() => jest.advanceTimersByTimeAsync(NATIVE_READ_TIMEOUT_MS));

    expect(result.current).toEqual({ ready: true, launchedByAlert: false, fromIcon: false });
  });

  it("a snooze from the Android alarm overlay counts as an alert launch", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    mockSnoozeQueue.mockResolvedValue([SNOOZED]);
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await answer(null);

    expect(result.current).toEqual({ ready: true, launchedByAlert: true, fromIcon: false });
  });

  it("waits for the snooze queue before it is ready", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    let resolveQueue: (rows: unknown[]) => void = () => undefined;
    mockSnoozeQueue.mockReturnValue(new Promise((done) => (resolveQueue = done)));
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await answer(null);
    expect(result.current.ready).toBe(false);

    await act(async () => resolveQueue([SNOOZED]));
    expect(result.current).toEqual({ ready: true, launchedByAlert: true, fromIcon: false });
  });

  it("an empty snooze queue is a normal launch", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await answer(null);

    expect(result.current).toEqual({ ready: true, launchedByAlert: false, fromIcon: true });
  });

  it("a failed snooze read is a normal launch", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    mockSnoozeQueue.mockRejectedValue(new Error("no queue"));
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await answer(null);

    expect(result.current).toEqual({ ready: true, launchedByAlert: false, fromIcon: false });
  });

  it("reads no snooze queue on iOS", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    mockSnoozeQueue.mockResolvedValue([SNOOZED]);
    const answer = initialUrl();
    const { result } = await renderHook(() => useLaunchSource());

    await answer(null);

    expect(mockSnoozeQueue).not.toHaveBeenCalled();
    expect(result.current.launchedByAlert).toBe(false);
  });
});

describe("useLaunchSource with an alarm to open", () => {
  const launchWithNoLink = async () => {
    const answer = initialUrl();
    const hook = await renderHook(() => useLaunchSource());
    await answer(null);
    return hook.result;
  };
  const NOT_FROM_ICON = { ready: true, launchedByAlert: false, fromIcon: false };

  // Expo runs these reads and the font loads on one queue: a read ahead of the
  // fonts holds the first frame for as long as it takes.
  it.each([PlatformType.IOS, PlatformType.ANDROID])(
    "does not ask native on %s for an alarm record",
    async (os) => {
      jest.replaceProperty(Platform, "OS", os);

      expect((await launchWithNoLink()).current.fromIcon).toBe(true);
      expect(mockPendingChallenge).not.toHaveBeenCalled();
      expect(mockCompletedQueue).not.toHaveBeenCalled();
    }
  );

  // A known limit: the stored alarms are all this reads. The splash cover drops
  // by itself once the alarm screen opens.
  it.each([
    ["an open challenge", () => mockPendingChallenge.mockResolvedValue({ alarmId: ALARM_ID })],
    [
      "a row the overlay ended",
      () => mockCompletedQueue.mockResolvedValue([{ alarmId: ALARM_ID }]),
    ],
  ])("is from the icon for %s whose alarm is not stored", async (_name, arrange) => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    arrange();

    expect((await launchWithNoLink()).current.fromIcon).toBe(true);
  });

  it("is not from the icon when a scheduled alarm's time has passed", async () => {
    schedule(scheduled({ triggerTime: Date.now() - MINUTE_MS }));

    expect((await launchWithNoLink()).current).toEqual(NOT_FROM_ICON);
  });

  it("is not from the icon while an alarm's quiet runs", async () => {
    const triggerTime = Date.now() + MINUTE_MS;
    const alarmId = generateDeterministicUUID(
      getQuietKey(ScheduledAlarmType.FAJR, new Date(triggerTime))
    );
    schedule(scheduled({ alarmId, triggerTime, quietUsed: true }));

    expect((await launchWithNoLink()).current).toEqual(NOT_FROM_ICON);
  });

  it("is from the icon when the next alarm is still to come", async () => {
    schedule(scheduled({}));

    expect((await launchWithNoLink()).current.fromIcon).toBe(true);
  });

  it("is ready without waiting for the stored alarms, and not from the icon until they load", async () => {
    const finishRead = unreadAlarms();
    const result = await launchWithNoLink();
    expect(result.current).toEqual(NOT_FROM_ICON);

    await finishRead();

    expect(result.current.fromIcon).toBe(true);
  });

  it("is not from the icon when the stored alarms load with one past its time", async () => {
    const finishRead = unreadAlarms();
    const result = await launchWithNoLink();
    schedule(scheduled({ triggerTime: Date.now() - MINUTE_MS }));

    await finishRead();

    expect(result.current).toEqual(NOT_FROM_ICON);
  });

  it("is not from the icon when the launch tap is cleared before the alarm read answers", async () => {
    mockLastResponse = LAUNCH_TAP;
    const answer = initialUrl();
    const finishRead = unreadAlarms();
    const { result } = await renderHook(() => useLaunchSource());
    mockLastResponse = null;
    await finishRead();
    await answer(null);

    expect(result.current).toEqual({ ready: true, launchedByAlert: true, fromIcon: false });
  });

  it("is not from the icon when a tap is reported after the first render", async () => {
    const answer = initialUrl();
    const finishRead = unreadAlarms();
    const { result } = await renderHook(() => useLaunchSource());
    mockLastResponse = LAUNCH_TAP;
    await finishRead();
    await answer(null);

    expect(result.current.fromIcon).toBe(false);
  });
});

describe("useLaunchSource's log", () => {
  const logged = () => {
    const event = jest.spyOn(AppLogger, "event").mockImplementation(() => {});
    return () => event.mock.calls.filter(([e]) => e === LOG_EVENT.LAUNCH_SOURCE);
  };

  it("logs a plain launch once, when the reads answer", async () => {
    const calls = logged();
    const answer = initialUrl();
    await renderHook(() => useLaunchSource());
    expect(calls()).toEqual([]);

    await answer(null);

    expect(calls()).toEqual([
      [LOG_EVENT.LAUNCH_SOURCE, { tap: false, alarm: false, read: LAUNCH_READ.ANSWERED }],
    ]);
  });

  it("logs an alarm link and a tap", async () => {
    const calls = logged();
    mockLastResponse = LAUNCH_TAP;
    const answer = initialUrl();
    await renderHook(() => useLaunchSource());

    await answer(ALARM_URL);

    expect(calls()[0][1]).toEqual({ tap: true, alarm: true, read: LAUNCH_READ.ANSWERED });
  });

  it("logs a failed read", async () => {
    const calls = logged();
    jest.spyOn(Linking, "getInitialURL").mockRejectedValue(new Error("no url"));
    await renderHook(() => useLaunchSource());

    await act(async () => undefined);

    expect(calls()[0][1]).toMatchObject({ read: LAUNCH_READ.FAILED });
  });

  it("logs a read with no answer", async () => {
    const calls = logged();
    jest.useFakeTimers();
    initialUrl();
    await renderHook(() => useLaunchSource());

    await act(() => jest.advanceTimersByTimeAsync(NATIVE_READ_TIMEOUT_MS));

    expect(calls()).toHaveLength(1);
    expect(calls()[0][1]).toMatchObject({ read: LAUNCH_READ.TIMED_OUT });
  });
});
