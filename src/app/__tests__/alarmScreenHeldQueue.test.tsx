import { act, renderHook, screen, userEvent } from "@testing-library/react-native";
import { router } from "expo-router";

import AlarmCompleteScreen from "@/app/alarm-complete";
import AlarmRoute from "@/app/alarm";
import {
  ALARM_END_WAIT_MS,
  ALARM_SCREEN_READ_TIMEOUT_MS,
  ALARM_WORK_FIRST_MAX_MS,
} from "@/constants/Alarm";
import { RINGING_PART } from "@/constants/AlarmRinging";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { ScheduledAlarmType } from "@/enums/alarm";
import {
  clearAlarmScreenActive,
  forgetAlarmHandled,
  isAlarmHandled,
  openAlarmOnRequest,
  setAlarmScreenActive,
} from "@/hooks/useAlarmDeepLink";
import { useAlarmScreen } from "@/hooks/useAlarmScreen";
import i18n from "@/localization/i18n";
import { useAlarmStore } from "@/stores/alarm";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useAlarmStreakStore } from "@/stores/alarmStreak";
import { useEmergencyQuietStore } from "@/stores/emergencyQuiet";
import { afterAlarmWork } from "@/utils/alarmWorkFirst";
import * as alarmScheduler from "@/utils/alarmScheduler";
import { alarmLog } from "@/utils/alarmReport";
import { argsOf, asyncCalls, nativeResults, resetNativeLog } from "@/test-helpers/expoAlarmLog";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("expo-alarm", () => jest.requireActual("@/test-helpers/expoAlarmLog").expoAlarmLogModule);
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));
// No stored place, so a completion arms nothing new.
jest.mock("@/utils/timesPlace", () => {
  const { TIMES_PLACE } = jest.requireActual("@/constants/Location");
  return { readTimesPlace: async () => TIMES_PLACE.DEFAULT };
});
const mockParams = { alarmId: "", alarmType: ScheduledAlarmType.FAJR as string };
/** What the stand-ins draw; read at render, so the factories share them. */
const mockText = {
  REDIRECTED: "redirected to Today",
  START: "open task",
  STOP: "stop, no task",
} as const;
const { REDIRECTED, START, STOP } = mockText;
jest.mock("expo-router", () => {
  const { createElement } = jest.requireActual("react");
  const { Text } = jest.requireActual("react-native");
  return {
    useLocalSearchParams: () => mockParams,
    useIsFocused: () => true,
    router: { replace: jest.fn() },
    Stack: { Screen: () => null },
    Redirect: () => createElement(Text, null, mockText.REDIRECTED),
  };
});
/** How many times the ringing screen's main button mounted. */
const mockMounts = { start: 0 };
// Stand-ins whose press reaches the screen's own handlers.
jest.mock("@/components/alarm/challenges", () => {
  const { createElement, useEffect } = jest.requireActual("react");
  const { Pressable, Text, View } = jest.requireActual("react-native");
  const press = (label: string, onPress: () => void, disabled: boolean) =>
    createElement(
      Pressable,
      { accessibilityRole: "button", accessibilityState: { disabled }, disabled, onPress },
      createElement(Text, null, label)
    );
  return {
    TaskStart: (props: { onStart: () => void; onStop: () => void; disabled?: boolean }) => {
      useEffect(() => {
        mockMounts.start += 1;
      }, []);
      const disabled = props.disabled === true;
      return createElement(
        View,
        null,
        press(mockText.START, props.onStart, disabled),
        press(mockText.STOP, props.onStop, disabled)
      );
    },
    TaskShell: () => null,
  };
});

const ALARM_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const THIRD_ID = "33333333-3333-4333-8333-333333333333";
const MINUTE_MS = 60_000;
const t = i18n.t.bind(i18n);

// Expo's shared serial queue: held, every async call waits; released, they
// answer in order, each with what it would answer at that moment.
const queue = {
  held: false,
  waiting: [] as (() => void)[],
  /** Every async call that reached the queue, by name. */
  asked: [] as string[],
  /** What getPendingChallenge answers; null when no challenge is open. */
  pendingId: null as string | null,
};
/** Whether the app's alarm sound plays, as the native calls leave it. */
const sound = { on: false };
const holdQueue = () => {
  asyncCalls.through = (name, settle) =>
    new Promise((resolve, reject) => {
      queue.asked.push(name);
      const run = () => {
        try {
          resolve(settle());
        } catch (error) {
          reject(error);
        }
      };
      if (queue.held) queue.waiting.push(run);
      else run();
    });
  nativeResults.getPendingChallenge = () =>
    queue.pendingId === null
      ? null
      : { alarmId: queue.pendingId, alarmType: ScheduledAlarmType.FAJR, title: "", timestamp: 0 };
  nativeResults.getCompletedAlarmIds = [];
  nativeResults.getFutureAlarmIds = [];
  nativeResults.cancelAllBackups = 0;
  nativeResults.isAlarmSoundPlaying = () => sound.on;
  nativeResults.startAlarmSound = () => (sound.on = true);
  nativeResults.stopAlarmSound = () => !(sound.on = false);
  nativeResults.stopAllAlarmEffects = () => !(sound.on = false);
};
const releaseQueue = async () => {
  queue.held = false;
  await act(async () => {
    while (queue.waiting.length > 0) {
      queue.waiting.shift()?.();
      await Promise.resolve();
    }
    await jest.advanceTimersByTimeAsync(0);
  });
};

/** An alarm whose trigger passed a minute ago, as a ringing one's record is. */
const saveRinging = (alarmId: string) =>
  useAlarmStore.setState({
    scheduledAlarms: {
      [alarmId]: {
        alarmId,
        alarmType: ScheduledAlarmType.FAJR,
        title: ScheduledAlarmType.FAJR,
        triggerTime: Date.now() - MINUTE_MS,
        liveActivityId: null,
        snoozeCount: 0,
      },
    },
  });

const openRoute = async () => {
  await renderWithTheme(<AlarmRoute />);
  await act(async () => undefined);
};
const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
/** Opens the route and waits out the read's limit, so the screen draws. */
const openRinging = async () => {
  await openRoute();
  await pass(ALARM_SCREEN_READ_TIMEOUT_MS);
};

const press = async (name: string | RegExp) => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await user.press(screen.getByRole("button", { name }));
};

const SETTINGS = useAlarmSettingsStore.getState();
const STREAK = useAlarmStreakStore.getState();
const SNOOZE = new RegExp(
  t("alarm.ringing.snooze", { count: SETTINGS.fajr.snooze.durationMinutes })
);

const renderScreen = () => renderHook(() => useAlarmScreen(ALARM_ID, ScheduledAlarmType.FAJR));

/** Whether a permission read asked now goes before the longest wait. */
const readGoes = async () => {
  let went = false;
  void afterAlarmWork(ALARM_WORK_FIRST_MAX_MS).then(() => {
    went = true;
  });
  await act(async () => undefined);
  return went;
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 17, 5, 0) });
  jest.mocked(router.replace).mockClear();
  jest.mocked(alarmLog.e).mockClear();
  resetNativeLog();
  resetMemoryKv();
  queue.held = false;
  queue.waiting = [];
  queue.asked = [];
  queue.pendingId = null;
  sound.on = false;
  holdQueue();
  mockMounts.start = 0;
  forgetAlarmHandled(ALARM_ID);
  mockParams.alarmId = ALARM_ID;
  mockParams.alarmType = ScheduledAlarmType.FAJR;
  useAlarmStore.setState({ scheduledAlarms: {} });
  useAlarmSettingsStore.setState(SETTINGS, true);
  useAlarmStreakStore.setState(STREAK, true);
});
afterEach(async () => {
  await releaseQueue();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("the ringing alarm while a native call ahead of it never answers", () => {
  beforeEach(() => {
    queue.held = true;
  });

  it("draws from the saved alarm once the read's limit passes, and not before", async () => {
    saveRinging(ALARM_ID);
    await openRoute();

    await pass(ALARM_SCREEN_READ_TIMEOUT_MS - 1);
    expect(screen.queryByRole("button", { name: START })).toBeNull();
    await pass(1);

    expect(screen.getByRole("button", { name: START })).toBeVisible();
  });

  it("opens Today for an alarm the app holds no ringing record of", async () => {
    await openRinging();

    expect(screen.getByText(REDIRECTED)).toBeVisible();
  });

  it("silences the alarm and records it ended at the press, and leaves after the wait", async () => {
    saveRinging(ALARM_ID);
    await openRinging();

    await press(STOP);

    // Both are sync calls, so the held queue cannot stop them.
    expect(argsOf("stopAllAlarmEffects")).not.toHaveLength(0);
    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    expect(isAlarmHandled(ALARM_ID)).toBe(true);
    expect(router.replace).not.toHaveBeenCalled();
    await pass(ALARM_END_WAIT_MS);
    expect(router.replace).toHaveBeenCalledWith(BACK_DESTINATION.HOME.href);
  });

  it("sends each native stop once when the queue frees, however often Stop was pressed", async () => {
    saveRinging(ALARM_ID);
    await openRinging();

    await press(STOP);
    await press(STOP);
    await releaseQueue();
    await pass(ALARM_END_WAIT_MS);

    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
    expect(argsOf("clearPendingChallenge")).toEqual([[ALARM_ID]]);
    expect(argsOf("cancelAllBackups")).toHaveLength(1);
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
  });

  it("asks for one snooze and records no completion, however often Snooze was pressed", async () => {
    saveRinging(ALARM_ID);
    await openRinging();

    await press(SNOOZE);
    await press(SNOOZE);
    // The snooze is not armed yet; a completion now leaves nothing to ring.
    expect(argsOf("markAlarmCompleted")).toEqual([]);
    await releaseQueue();

    expect(argsOf("scheduleAlarm")).toHaveLength(1);
  });
});

describe("Stop and Snooze while a native call never answers", () => {
  beforeEach(() => {
    queue.held = true;
    saveRinging(ALARM_ID);
  });

  it("disables Snooze once Stop is pressed, and arms no snooze", async () => {
    await openRinging();

    await press(STOP);

    expect(screen.getByRole("button", { name: SNOOZE })).toBeDisabled();
    await releaseQueue();
    expect(argsOf("scheduleAlarm")).toEqual([]);
  });

  it("disables Stop once Snooze is pressed, and ends nothing", async () => {
    await openRinging();

    await press(SNOOZE);

    expect(screen.getByRole("button", { name: STOP })).toBeDisabled();
    expect(screen.getByRole("button", { name: SNOOZE })).toBeDisabled();
    await releaseQueue();
    await pass(ALARM_END_WAIT_MS);
    expect(argsOf("scheduleAlarm")).toHaveLength(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("keeps the first verb when Stop then Snooze reach the screen together", async () => {
    const { result } = await renderScreen();

    await act(async () => {
      void result.current.handleStop();
      void result.current.handleSnooze();
    });
    await releaseQueue();
    await pass(ALARM_END_WAIT_MS);

    expect(argsOf("scheduleAlarm")).toEqual([]);
    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("keeps the first verb when Snooze then Stop reach the screen together", async () => {
    const { result } = await renderScreen();

    await act(async () => {
      void result.current.handleSnooze();
      void result.current.handleStop();
    });
    await releaseQueue();
    await pass(ALARM_END_WAIT_MS);

    expect(argsOf("scheduleAlarm")).toHaveLength(1);
    expect(router.replace).not.toHaveBeenCalled();
    expect(result.current.isSnoozed).toBe(true);
  });

  it("lets Stop end the alarm once a held snooze passes its wait", async () => {
    await openRinging();
    await press(SNOOZE);
    await pass(ALARM_END_WAIT_MS - 1);
    expect(screen.getByRole("button", { name: STOP })).toBeDisabled();

    await pass(1);
    expect(screen.getByRole("button", { name: STOP })).toBeEnabled();
    expect(screen.getByRole("button", { name: SNOOZE })).toBeDisabled();
    await press(STOP);
    await pass(ALARM_END_WAIT_MS);

    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    expect(sound.on).toBe(false);
  });

  it("ends the snooze's alarm too when the held snooze answers after Stop", async () => {
    const { result } = await renderScreen();
    await act(async () => {
      void result.current.handleSnooze();
    });
    await pass(ALARM_END_WAIT_MS);
    await act(async () => {
      void result.current.handleStop();
    });

    await releaseQueue();
    await pass(ALARM_END_WAIT_MS);

    // The replaced alarm is cancelled first, then the one the snooze armed.
    const [, [snoozeId]] = argsOf("cancelAlarm");
    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID], [expect.any(String)]]);
    expect(argsOf("scheduleAlarm")).toEqual([[expect.objectContaining({ id: snoozeId })]]);
    expect(useAlarmStore.getState().scheduledAlarms).toEqual({});
    expect(result.current.isSnoozed).toBe(false);
    expect(sound.on).toBe(false);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("lets Stop end the snoozed alarm once the snooze is set", async () => {
    await openRinging();
    await press(SNOOZE);
    await releaseQueue();

    await press(STOP);
    await pass(ALARM_END_WAIT_MS);

    expect(router.replace).toHaveBeenCalledTimes(1);
  });
});

describe("the emergency quiet beside Stop and Snooze on a held queue", () => {
  beforeEach(() => {
    queue.held = true;
    saveRinging(ALARM_ID);
  });

  it("offers no quiet while a snooze is being set, and confirms none", async () => {
    const { result } = await renderScreen();
    const quiets = useEmergencyQuietStore.getState().ledger;

    await act(async () => {
      void result.current.handleSnooze();
    });
    expect(result.current.emergency.snoozed).toBe(true);
    await act(async () => {
      void result.current.emergency.confirm();
    });
    await releaseQueue();

    expect(argsOf("scheduleAlarm")).toHaveLength(1);
    expect(useEmergencyQuietStore.getState().ledger).toEqual(quiets);
    expect(result.current.isSnoozed).toBe(true);
  });

  it("takes no snooze while a quiet is being confirmed", async () => {
    const { result } = await renderScreen();

    await act(async () => {
      void result.current.emergency.confirm();
      void result.current.handleSnooze();
    });
    await releaseQueue();

    expect(argsOf("scheduleAlarm")).toHaveLength(1);
    expect(result.current.isSnoozed).toBe(false);
    expect(result.current.emergency.quietUntil).not.toBeNull();
  });
});

describe("the alarm sound started before a held queue frees", () => {
  beforeEach(() => {
    queue.held = true;
    saveRinging(ALARM_ID);
  });

  it("stays off after Snooze", async () => {
    await openRinging();
    expect(queue.asked).toContain("startAlarmSound");

    await press(SNOOZE);
    await releaseQueue();

    expect(sound.on).toBe(false);
  });

  it("stays off after Stop, when another alarm's challenge is the open one", async () => {
    queue.pendingId = OTHER_ID;
    await openRinging();

    await press(STOP);
    await releaseQueue();

    expect(sound.on).toBe(false);
  });

  it("still plays when nothing ended the ring", async () => {
    await openRinging();

    await releaseQueue();

    expect(sound.on).toBe(true);
  });
});

describe("ending the alarm while a native call never answers", () => {
  beforeEach(() => {
    queue.held = true;
    saveRinging(ALARM_ID);
  });

  it("ends once when a solve and a Stop land together", async () => {
    const { result } = await renderScreen();

    await act(async () => {
      void result.current.handleChallengeComplete();
      void result.current.handleStop();
    });
    await releaseQueue();
    await pass(ALARM_END_WAIT_MS);

    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
    expect(argsOf("cancelAllBackups")).toHaveLength(1);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("leaves after the wait to the millisecond", async () => {
    const { result } = await renderScreen();

    await act(async () => {
      void result.current.handleStop();
    });
    await pass(ALARM_END_WAIT_MS - 1);
    expect(router.replace).not.toHaveBeenCalled();
    await pass(1);

    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("finishes the ending after the screen has gone, and leaves only once", async () => {
    await openRinging();
    await press(STOP);
    await pass(ALARM_END_WAIT_MS);
    expect(router.replace).toHaveBeenCalledWith(BACK_DESTINATION.HOME.href);
    await act(async () => screen.unmount());
    expect(argsOf("cancelAlarm")).toEqual([]);

    await releaseQueue();

    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
    expect(argsOf("clearPendingChallenge")).toEqual([[ALARM_ID]]);
    expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("records the completion at the press while a quiet is being confirmed", async () => {
    const { result } = await renderScreen();
    await act(async () => {
      void result.current.emergency.confirm();
    });
    await pass(0);
    expect(argsOf("scheduleAlarm")).not.toHaveLength(0);

    await act(async () => {
      void result.current.handleStop();
    });

    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
  });

  it("goes on with the ending, and leaves once, when the native silencing throws", async () => {
    nativeResults.stopAllAlarmEffects = () => {
      throw new Error("no audio session");
    };
    const { result } = await renderScreen();

    await act(async () => {
      void result.current.handleStop();
    });
    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    expect(alarmLog.e).toHaveBeenCalled();
    await releaseQueue();
    await pass(ALARM_END_WAIT_MS);

    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("logs an ending that rejects, leaves at once, and a second Stop does nothing more", async () => {
    queue.held = false;
    // The streak write comes after the completion, so the alarm has ended.
    useAlarmStreakStore.setState({
      recordFajrOutcome: () => {
        throw new Error("streak write failed");
      },
    });
    const ending = jest.spyOn(alarmScheduler, "completeAndRescheduleAlarm");
    const { result } = await renderScreen();

    await act(async () => {
      void result.current.handleStop();
    });
    await act(async () => {
      void result.current.handleStop();
    });

    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    expect(alarmLog.e).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(ending).toHaveBeenCalledTimes(1);
  });

  it("clears only its own screen guard when a late solve settles", async () => {
    const { result, unmount } = await renderScreen();
    await act(async () => {
      void result.current.handleChallengeComplete();
    });
    await act(async () => unmount());
    setAlarmScreenActive(OTHER_ID);

    await releaseQueue();
    await pass(ALARM_END_WAIT_MS * 2);

    // The other alarm's screen is still up, so nothing may open over it.
    expect(openAlarmOnRequest(THIRD_ID, ScheduledAlarmType.FAJR)).toBe(false);
    clearAlarmScreenActive(OTHER_ID);
  });
});

describe("the ringing alarm when the read answers late", () => {
  beforeEach(() => {
    queue.held = true;
    saveRinging(ALARM_ID);
  });

  it("keeps the screen it drew when the answer names this alarm", async () => {
    queue.pendingId = ALARM_ID;
    await openRinging();

    await releaseQueue();

    expect(screen.getByRole("button", { name: START })).toBeVisible();
    expect(screen.queryByText(REDIRECTED)).toBeNull();
    expect(mockMounts.start).toBe(1);
  });

  it("stays on this alarm when the answer names another", async () => {
    queue.pendingId = OTHER_ID;
    await openRinging();

    await releaseQueue();

    expect(screen.getByRole("button", { name: START })).toBeVisible();
    expect(screen.queryByText(REDIRECTED)).toBeNull();
    expect(mockMounts.start).toBe(1);
  });

  it("ends a stopped alarm once when the answer comes after the press", async () => {
    queue.pendingId = ALARM_ID;
    await openRinging();

    await press(STOP);
    await releaseQueue();

    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
  });
});

describe("the ringing alarm when the read answers at once", () => {
  it("draws before the limit for an alarm the native challenge names", async () => {
    // A record not yet due: only the native answer can open the screen.
    saveRinging(ALARM_ID);
    useAlarmStore.setState((state) => ({
      scheduledAlarms: {
        [ALARM_ID]: {
          ...state.scheduledAlarms[ALARM_ID],
          triggerTime: Date.now() + 60 * MINUTE_MS,
        },
      },
    }));
    queue.pendingId = ALARM_ID;
    await openRoute();

    expect(screen.getByRole("button", { name: START })).toBeVisible();
  });

  it("opens Today at once for an alarm not ringing", async () => {
    queue.pendingId = OTHER_ID;
    await openRoute();

    expect(screen.getByText(REDIRECTED)).toBeVisible();
  });

  it("goes home as soon as a stop is recorded", async () => {
    saveRinging(ALARM_ID);
    queue.pendingId = ALARM_ID;
    await openRoute();

    await press(STOP);
    await act(async () => undefined);

    expect(router.replace).toHaveBeenCalledWith(BACK_DESTINATION.HOME.href);
    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
  });
});

describe("the permission read beside the ringing alarm", () => {
  it("waits while the route still checks a held read", async () => {
    queue.held = true;
    saveRinging(ALARM_ID);
    await openRoute();
    await pass(ALARM_SCREEN_READ_TIMEOUT_MS - 1);

    expect(await readGoes()).toBe(false);
  });

  it("waits while the alarm rings and goes when the screen closes", async () => {
    saveRinging(ALARM_ID);
    queue.pendingId = ALARM_ID;
    await openRoute();
    expect(await readGoes()).toBe(false);

    await act(async () => screen.unmount());

    expect(await readGoes()).toBe(true);
  });

  it("waits through the ending after Stop, and goes once it settles", async () => {
    queue.held = true;
    saveRinging(ALARM_ID);
    await openRinging();

    await press(STOP);
    expect(await readGoes()).toBe(false);
    await releaseQueue();

    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
    expect(await readGoes()).toBe(true);
  });

  it("goes at Stop's wait when the ending never settles", async () => {
    queue.held = true;
    saveRinging(ALARM_ID);
    const { result } = await renderScreen();
    await act(async () => {
      void result.current.handleStop();
    });

    await pass(ALARM_END_WAIT_MS - 1);
    expect(await readGoes()).toBe(false);
    await pass(1);

    expect(await readGoes()).toBe(true);
  });

  it("goes at the solve's wait when its ending never settles", async () => {
    queue.held = true;
    saveRinging(ALARM_ID);
    const { result } = await renderScreen();
    await act(async () => {
      void result.current.handleChallengeComplete();
    });

    await pass(ALARM_END_WAIT_MS - 1);
    expect(await readGoes()).toBe(false);
    await pass(1);

    expect(await readGoes()).toBe(true);
  });

  it("goes once the emergency quiet runs, and waits again when it rings", async () => {
    saveRinging(ALARM_ID);
    const { result } = await renderScreen();
    await act(async () => {
      void result.current.emergency.confirm();
    });
    await pass(0);

    expect(result.current.emergency.quietUntil).not.toBeNull();
    expect(await readGoes()).toBe(true);
  });

  it("waits while a snooze is being set, and goes once it is", async () => {
    queue.held = true;
    saveRinging(ALARM_ID);
    await openRinging();

    await press(SNOOZE);
    expect(await readGoes()).toBe(false);
    await releaseQueue();

    expect(await readGoes()).toBe(true);
  });

  it("goes as soon as the screen opens Today instead", async () => {
    queue.pendingId = OTHER_ID;
    await openRoute();

    expect(screen.getByText(REDIRECTED)).toBeVisible();
    expect(await readGoes()).toBe(true);
  });
});

describe("the completed-alarm screen while a native call never answers", () => {
  it("draws its panel and closes to Today, asking the queue nothing", async () => {
    queue.held = true;
    await renderWithTheme(<AlarmCompleteScreen />);

    expect(screen.getByTestId(RINGING_PART.SOLVED)).toBeVisible();
    await press(t("alarm.guide.done"));
    expect(router.replace).toHaveBeenCalledWith(BACK_DESTINATION.HOME.href);
    expect(queue.asked).toEqual([]);
  });
});
