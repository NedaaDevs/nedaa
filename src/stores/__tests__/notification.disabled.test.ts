import { SchedulingSkipReason } from "@/enums/notifications";
import { useNotificationStore } from "@/stores/notification";
import { cancelAllAlerts, scheduleAllNotifications } from "@/utils/notificationScheduler";

jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("@/utils/notifications", () => ({ cancelAllScheduledNotifications: jest.fn() }));
jest.mock("@/utils/notificationScheduler", () => ({
  cancelAllAlerts: jest.fn(),
  scheduleAllNotifications: jest.fn(),
  shouldReschedule: jest.fn(() => false),
}));
jest.mock("@/utils/customSoundManager", () => ({ buildUsedSoundsSet: jest.fn(() => new Set()) }));
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    flush: jest.fn(),
    getSettings: jest.fn(() => Promise.resolve(null)),
    getRemainingCount: jest.fn(() => Promise.resolve(0)),
  },
}));

// A stored false is a person who had the removed switch off, waiting on the removal to finish.
it("books nothing and silences the native athans while the switch removal is pending", async () => {
  useNotificationStore.setState((state) => ({ settings: { ...state.settings, enabled: false } }));

  const result = await useNotificationStore.getState().scheduleAllNotifications();

  expect(result.skipReason).toBe(SchedulingSkipReason.ALERTS_SWITCH_PENDING);
  expect(cancelAllAlerts).toHaveBeenCalledTimes(1);
  expect(scheduleAllNotifications).not.toHaveBeenCalled();
});

it("keeps the booking owed and resolves when the cancel fails", async () => {
  useNotificationStore.setState((state) => ({
    settings: { ...state.settings, enabled: false },
    pendingReschedule: true,
    batchDepth: 0,
  }));
  const failure = new Error("native failure");
  (cancelAllAlerts as jest.Mock).mockRejectedValueOnce(failure);

  const result = await useNotificationStore.getState().scheduleAllNotifications();

  expect(result).toEqual({ success: false, scheduledCount: 0, error: failure });
  (cancelAllAlerts as jest.Mock).mockRejectedValueOnce(failure);
  await expect(useNotificationStore.getState().requestReschedule()).resolves.toBeUndefined();
  expect(useNotificationStore.getState().pendingReschedule).toBe(true);
});
