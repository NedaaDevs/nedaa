import { appSetup } from "@/services/setup";
import { CITY_CHECK_TRIGGER } from "@/constants/CityCheck";
import { ensureAlarmsScheduled } from "@/utils/alarmScheduler";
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
  awaitPendingReapply: async () => true,
  useProviderSettingsStore: {
    getState: () => ({ clearPendingReapply: mockClearPendingReapply }),
  },
}));
const mockQadaCalls: string[] = [];
jest.mock("@/services/qadaWidgetOps", () => ({
  drainWidgetOps: async () => {
    mockQadaCalls.push("drain");
    return false;
  },
}));
jest.mock("@/stores/qada", () => ({
  useQadaStore: {
    getState: () => ({
      loadData: async () => {
        mockQadaCalls.push("load");
      },
    }),
  },
}));
jest.mock("@/stores/umrahGuide", () => ({
  useUmrahGuideStore: { getState: () => ({ initializeDb: async () => {} }) },
}));
jest.mock("@/utils/alarmScheduler", () => ({
  ensureAlarmsScheduled: jest.fn(async () => {}),
  waitForAlarmStores: async () => {},
}));
jest.mock("@/utils/alarmCopy", () => ({ registerAlarmCopySync: () => {} }));
jest.mock("@/utils/alarmLook", () => ({ registerAlarmLookSync: () => {} }));
jest.mock("@/utils/alarmSettingsSync", () => ({ pushSavedWakeTasks: jest.fn(async () => {}) }));
jest.mock("@/utils/alertsSwitchRemoval", () => ({
  finishAlertsSwitchRemoval: jest.fn(async () => {}),
}));
jest.mock("@/utils/foregroundReschedule", () => ({ registerForegroundReschedule: () => {} }));
jest.mock("expo-widget", () => ({
  reloadPrayerWidgets: () => {},
  setWidgetReloadErrorHandler: () => {},
}));
jest.mock("@/services/widgetPayloads", () => ({ syncWidgetPayloads: async () => {} }));
jest.mock("@/services/widgetDiagnostics", () => ({
  logLaunchWidgetAttachContext: () => {},
  logWidgetReloadError: () => {},
}));
jest.mock("@/tasks/backgroundRefresh", () => ({ registerBackgroundRefresh: async () => {} }));
jest.mock("@/services/background-task-log", () => ({
  BackgroundTaskLog: { initialize: async () => {} },
}));
jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log } };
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
