import { appSetup } from "@/services/setup";
import { CITY_CHECK_TRIGGER } from "@/constants/CityCheck";
import { LOG_EVENT, SETUP_STEP, type SetupStep } from "@/constants/LogEvents";
import { BackgroundTaskLog } from "@/services/background-task-log";
import { drainWidgetOps } from "@/services/qadaWidgetOps";
import { syncWidgetPayloads } from "@/services/widgetPayloads";
import { awaitPendingReapply } from "@/stores/providerSettings";
import { registerBackgroundRefresh } from "@/tasks/backgroundRefresh";
import { AppLogger } from "@/utils/appLogger";
import { ensureAlarmsScheduled, waitForAlarmStores } from "@/utils/alarmScheduler";
import { reloadPrayerWidgets } from "expo-widget";
import { pushSavedWakeTasks } from "@/utils/alarmSettingsSync";
import { finishAlertsSwitchRemoval } from "@/utils/alertsSwitchRemoval";

const mockClearPendingReapply = jest.fn();
const mockRunCityCheck = jest.fn();
const mockScreenshotMode = { on: false };

jest.mock("@/services/cityCheck", () => ({
  runCityCheck: (trigger: string) => mockRunCityCheck(trigger),
}));
jest.mock("@/screenshot-mode/flag", () => ({
  get IS_SCREENSHOT_MODE() {
    return mockScreenshotMode.on;
  },
}));

jest.mock("@/stores/providerSettings", () => ({
  awaitPendingReapply: jest.fn(async () => true),
  useProviderSettingsStore: {
    getState: () => ({ clearPendingReapply: mockClearPendingReapply }),
  },
}));
const mockQadaCalls: string[] = [];
const mockLoadQada = jest.fn(async () => {
  mockQadaCalls.push("load");
});
const mockInitUmrah = jest.fn(async () => {});
jest.mock("@/services/qadaWidgetOps", () => ({
  drainWidgetOps: jest.fn(async () => {
    mockQadaCalls.push("drain");
    return false;
  }),
}));
jest.mock("@/stores/qada", () => ({
  useQadaStore: { getState: () => ({ loadData: () => mockLoadQada() }) },
}));
jest.mock("@/stores/umrahGuide", () => ({
  useUmrahGuideStore: { getState: () => ({ initializeDb: () => mockInitUmrah() }) },
}));
jest.mock("@/utils/alarmScheduler", () => ({
  ensureAlarmsScheduled: jest.fn(async () => {}),
  waitForAlarmStores: jest.fn(async () => {}),
}));
jest.mock("@/utils/alarmCopy", () => ({ registerAlarmCopySync: () => {} }));
jest.mock("@/utils/alarmLook", () => ({ registerAlarmLookSync: () => {} }));
jest.mock("@/utils/alarmSettingsSync", () => ({ pushSavedWakeTasks: jest.fn(async () => {}) }));
jest.mock("@/utils/alertsSwitchRemoval", () => ({
  finishAlertsSwitchRemoval: jest.fn(async () => {}),
}));
jest.mock("@/utils/foregroundReschedule", () => ({ registerForegroundReschedule: () => {} }));
jest.mock("expo-widget", () => ({
  reloadPrayerWidgets: jest.fn(),
  setWidgetReloadErrorHandler: () => {},
}));
jest.mock("@/services/widgetPayloads", () => ({ syncWidgetPayloads: jest.fn(async () => {}) }));
jest.mock("@/services/widgetDiagnostics", () => ({
  logLaunchWidgetAttachContext: () => {},
  logWidgetReloadError: () => {},
}));
jest.mock("@/tasks/backgroundRefresh", () => ({
  registerBackgroundRefresh: jest.fn(async () => {}),
}));
jest.mock("@/services/background-task-log", () => ({
  BackgroundTaskLog: { initialize: jest.fn(async () => {}) },
}));
jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log, event: jest.fn() } };
});

/** Runs the launch setup with a load that resolves `landed`. */
const launch = async (landed: boolean) => {
  const loadPrayerTimes = jest.fn(async () => landed);
  await appSetup({ loadPrayerTimes } as never, { scheduleAllNotifications } as never);
  return loadPrayerTimes;
};

const scheduleAllNotifications = jest.fn(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  mockScreenshotMode.on = false;
  mockRunCityCheck.mockReturnValue(Promise.resolve());
});

describe("appSetup Qada", () => {
  it("writes the widget's taps before the store loads", async () => {
    mockQadaCalls.length = 0;

    await launch(true);

    expect(mockQadaCalls).toEqual(["drain", "load"]);
  });
});

describe("appSetup city check", () => {
  it("starts the city check at launch without waiting for it", async () => {
    mockRunCityCheck.mockReturnValue(new Promise(() => {}));

    await launch(true);

    expect(mockRunCityCheck).toHaveBeenCalledWith(CITY_CHECK_TRIGGER.LAUNCH);
    expect(scheduleAllNotifications).toHaveBeenCalled();
  });

  it("skips the city check in screenshot mode", async () => {
    mockScreenshotMode.on = true;

    await launch(true);

    expect(mockRunCityCheck).not.toHaveBeenCalled();
  });
});

describe("appSetup with a pending reapply", () => {
  it("forces the load", async () => {
    const loadPrayerTimes = await launch(true);

    expect(loadPrayerTimes).toHaveBeenCalledWith(true);
  });

  it("clears the reapply flag once every year lands", async () => {
    await launch(true);

    expect(mockClearPendingReapply).toHaveBeenCalledTimes(1);
  });

  // Next year's rows hold the old settings until their own fetch lands.
  it("keeps the reapply flag while the load owes a year", async () => {
    await launch(false);

    expect(mockClearPendingReapply).not.toHaveBeenCalled();
    expect(ensureAlarmsScheduled).toHaveBeenCalled();
  });

  // Arming reads the stack native holds.
  it("writes the saved wake-up tasks to native before arming alarms", async () => {
    let finishPush = () => {};
    jest.mocked(pushSavedWakeTasks).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishPush = resolve;
      })
    );

    const launched = launch(false);
    await new Promise(process.nextTick);
    expect(pushSavedWakeTasks).toHaveBeenCalled();
    expect(ensureAlarmsScheduled).not.toHaveBeenCalled();

    finishPush();
    await launched;
    expect(ensureAlarmsScheduled).toHaveBeenCalled();
  });
});

describe("appSetup with the alerts switch removal", () => {
  // Cached times keep alerts editable during a refetch, so removal comes first.
  it("finishes the removal before the prayer times load", async () => {
    let finish = () => {};
    jest.mocked(finishAlertsSwitchRemoval).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      })
    );
    const loadPrayerTimes = jest.fn(async () => true);

    const launched = appSetup({ loadPrayerTimes } as never, { scheduleAllNotifications } as never);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadPrayerTimes).not.toHaveBeenCalled();

    finish();
    await launched;
    expect(loadPrayerTimes).toHaveBeenCalled();
  });

  it("finishes the removal even when the prayer times fail to load", async () => {
    const loadPrayerTimes = jest.fn(async () => {
      throw new Error("offline");
    });
    jest.spyOn(console, "error").mockImplementationOnce(() => {});

    await appSetup({ loadPrayerTimes } as never, { scheduleAllNotifications } as never);

    expect(finishAlertsSwitchRemoval).toHaveBeenCalledTimes(1);
  });

  // A person who had the in-app switch off must get nothing booked before it finishes.
  it("books notifications only after the removal finishes", async () => {
    let finish = () => {};
    jest.mocked(finishAlertsSwitchRemoval).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      })
    );

    const launched = launch(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(finishAlertsSwitchRemoval).toHaveBeenCalledTimes(1);
    expect(scheduleAllNotifications).not.toHaveBeenCalled();

    finish();
    await launched;
    expect(scheduleAllNotifications).toHaveBeenCalled();
  });
});

describe("appSetup when a step fails", () => {
  const BOOM = new Error("boom");
  const reject = <T>(fn: (...args: never[]) => Promise<T>) =>
    jest.mocked(fn).mockRejectedValueOnce(BOOM);

  // The steps appSetup runs; the hook names the others.
  type AppSetupStep = Exclude<
    SetupStep,
    | typeof SETUP_STEP.INIT_DATABASES
    | typeof SETUP_STEP.INIT_CUSTOM_SOUNDS
    | typeof SETUP_STEP.APP_SETUP
  >;

  // Throws in one step. A new step fails the build until it is added here.
  const FAIL: Record<AppSetupStep, () => void> = {
    [SETUP_STEP.AWAIT_REAPPLY]: () => reject(awaitPendingReapply),
    [SETUP_STEP.LOAD_PRAYER_TIMES]: () => undefined,
    [SETUP_STEP.WAIT_ALARM_STORES]: () => reject(waitForAlarmStores),
    [SETUP_STEP.PUSH_WAKE_TASKS]: () => reject(pushSavedWakeTasks),
    [SETUP_STEP.SCHEDULE_ALARMS]: () => reject(ensureAlarmsScheduled),
    [SETUP_STEP.DRAIN_QADA_WIDGET]: () => reject(drainWidgetOps),
    [SETUP_STEP.LOAD_QADA]: () => reject(mockLoadQada),
    [SETUP_STEP.INIT_UMRAH_DB]: () => reject(mockInitUmrah),
    [SETUP_STEP.SCHEDULE_NOTIFICATIONS]: () => reject(scheduleAllNotifications),
    [SETUP_STEP.INIT_TASK_LOG]: () => reject(BackgroundTaskLog.initialize),
    [SETUP_STEP.REGISTER_BACKGROUND_REFRESH]: () => reject(registerBackgroundRefresh),
    [SETUP_STEP.RELOAD_WIDGETS]: () =>
      jest.mocked(reloadPrayerWidgets).mockImplementationOnce(() => {
        throw BOOM;
      }),
    [SETUP_STEP.SYNC_WIDGETS]: () => reject(syncWidgetPayloads),
  };

  it.each(Object.entries(FAIL))("names the %s step", async (step, fail) => {
    fail();
    const loadPrayerTimes = jest.fn(async () => {
      if (step === SETUP_STEP.LOAD_PRAYER_TIMES) throw BOOM;
      return true;
    });

    await appSetup({ loadPrayerTimes } as never, { scheduleAllNotifications } as never);

    expect(AppLogger.event).toHaveBeenCalledTimes(1);
    expect(AppLogger.event).toHaveBeenCalledWith(LOG_EVENT.LAUNCH_SETUP_FAILED, { step }, BOOM);
  });

  it("logs nothing when every step succeeds", async () => {
    await launch(true);

    expect(AppLogger.event).not.toHaveBeenCalled();
  });
});
