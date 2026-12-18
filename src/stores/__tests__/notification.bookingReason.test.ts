import { BOOKING_KIND, BOOKING_LOG_EVENT, BOOKING_REASON } from "@/constants/logEvents/booking";
import { NOTIFICATION_FIELD, NOTIFICATION_TYPE } from "@/constants/Notification";
import { PRAYER_ID } from "@/constants/Prayer";
import { useNotificationStore } from "@/stores/notification";
import type { SchedulingResult } from "@/types/notification";
import { AppLogger } from "@/utils/appLogger";
import {
  cancelAllAlerts,
  scheduleAllNotifications,
  shouldReschedule,
} from "@/utils/notificationScheduler";

jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("@/utils/notificationScheduler", () => ({
  cancelAllAlerts: jest.fn(),
  scheduleAllNotifications: jest.fn(),
  shouldReschedule: jest.fn(() => true),
}));
jest.mock("@/utils/customSoundManager", () => ({ buildUsedSoundsSet: jest.fn(() => new Set()) }));
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    flush: jest.fn(),
    getSettings: jest.fn(() => Promise.resolve(null)),
    getRemainingCount: jest.fn(() => Promise.resolve(0)),
  },
}));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: { getState: jest.fn(() => ({ locationDetails: { timezone: "UTC" } })) },
}));
jest.mock("@/stores/prayerTimes", () => ({
  __esModule: true,
  default: { getState: jest.fn(() => ({ twoWeeksTimings: [] })) },
}));

const DONE: SchedulingResult = { success: true, scheduledCount: 1 };
// The scheduler's options are its seventh argument.
const OPTIONS_AT = 6;

const store = () => useNotificationStore.getState();
const scheduler = jest.mocked(scheduleAllNotifications);
/** The reason each scheduler run was given, in order. */
const reasons = () => scheduler.mock.calls.map((call) => call[OPTIONS_AT]?.reason);

beforeEach(() => {
  scheduler.mockReset();
  scheduler.mockResolvedValue(DONE);
  jest.mocked(shouldReschedule).mockReturnValue(true);
  useNotificationStore.setState((state) => ({
    settings: { ...state.settings, enabled: true, overrides: {} },
    pendingReschedule: false,
    batchDepth: 0,
  }));
});

describe("the reason a booking run is given", () => {
  it("is the caller's, or other when none is given", async () => {
    await store().scheduleAllNotifications(BOOKING_REASON.LAUNCH);
    await store().scheduleAllNotifications();
    expect(reasons()).toEqual([BOOKING_REASON.LAUNCH, BOOKING_REASON.OTHER]);
  });

  it("is the latest caller's for a run queued behind another", async () => {
    let finish: (result: SchedulingResult) => void = () => {};
    scheduler.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));

    const first = store().scheduleAllNotifications(BOOKING_REASON.LAUNCH);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const queued = store().scheduleAllNotifications(BOOKING_REASON.PLACE_CHANGED);
    const joined = store().scheduleAllNotifications(BOOKING_REASON.REMINDERS_CHANGED);
    finish(DONE);
    await Promise.all([first, queued, joined]);

    expect(reasons()).toEqual([BOOKING_REASON.LAUNCH, BOOKING_REASON.REMINDERS_CHANGED]);
  });

  it("names a settings change", async () => {
    await store().requestReschedule();
    expect(reasons()).toEqual([BOOKING_REASON.SETTINGS_CHANGED]);
  });

  it("names a new day, an owed run and a forced one", async () => {
    await store().rescheduleIfNeeded(false);
    useNotificationStore.setState({ pendingReschedule: true });
    await store().rescheduleIfNeeded(false);
    await store().rescheduleIfNeeded(true);
    expect(reasons()).toEqual([BOOKING_REASON.NEW_DAY, BOOKING_REASON.OWED, BOOKING_REASON.FORCED]);
  });
});

// The event's cleaner masks the error text; the plain logger would write it raw.
describe("a failed booking run in the store", () => {
  const plainError = () => jest.spyOn(AppLogger.create("notifications"), "e");
  const events = () => jest.spyOn(AppLogger, "event");

  afterEach(() => jest.restoreAllMocks());

  it("logs a failed cancel, while the switch removal is pending, as a run event", async () => {
    const failure = new Error("cancel refused");
    jest.mocked(cancelAllAlerts).mockRejectedValueOnce(failure);
    useNotificationStore.setState((state) => ({ settings: { ...state.settings, enabled: false } }));
    const e = plainError();
    const event = events();

    await store().scheduleAllNotifications(BOOKING_REASON.LAUNCH);

    expect(e).not.toHaveBeenCalled();
    expect(event).toHaveBeenCalledWith(
      BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
      { kind: BOOKING_KIND.PRAYER_TIMES, reason: BOOKING_REASON.LAUNCH },
      failure
    );
  });

  it("logs a batch's failed reschedule, after its body threw, as a run event", async () => {
    const failure = new Error("scheduler broke");
    scheduler.mockRejectedValueOnce(failure);
    const e = plainError();
    const event = events();

    await expect(
      store().withBatch(async () => {
        await store().updateOverride(
          PRAYER_ID.FAJR,
          NOTIFICATION_TYPE.PRAYER,
          NOTIFICATION_FIELD.VIBRATION,
          false
        );
        throw new Error("body broke");
      })
    ).rejects.toThrow("body broke");

    expect(e).not.toHaveBeenCalled();
    expect(event).toHaveBeenCalledWith(
      BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
      { kind: BOOKING_KIND.PRAYER_TIMES, reason: BOOKING_REASON.SETTINGS_CHANGED },
      failure
    );
  });
});
