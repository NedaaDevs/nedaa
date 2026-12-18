import { BOOKING_REFUSAL } from "@/constants/logEvents/booking";
import { scheduleNotification, scheduleRecurringNotification } from "@/utils/notifications";

const mockScheduleNotificationAsync = jest.fn((..._a: unknown[]) => Promise.resolve("notif-id"));
const mockPermission = jest.fn(() => Promise.resolve({ status: "granted" }));

jest.mock("expo-notifications", () => ({
  __esModule: true,
  scheduleNotificationAsync: (...a: unknown[]) => mockScheduleNotificationAsync(...a),
  getPermissionsAsync: () => mockPermission(),
  AndroidNotificationPriority: { HIGH: "high" },
  PermissionStatus: { GRANTED: "granted" },
  SchedulableTriggerInputTypes: { DAILY: "daily", WEEKLY: "weekly", TIME_INTERVAL: "timeInterval" },
}));
jest.mock("@/services/cleanup", () => ({ cleanupManager: { register: jest.fn() } }));

const CONTENT = { title: "title", body: "body" };
const ONE_MINUTE_MS = 60_000;

beforeEach(() => {
  mockScheduleNotificationAsync.mockClear();
  mockPermission.mockClear();
});

describe("a refused booking names its cause", () => {
  it("past time", async () => {
    const answer = await scheduleNotification(new Date(Date.now() - ONE_MINUTE_MS), CONTENT);
    expect(answer).toMatchObject({ success: false, refusal: BOOKING_REFUSAL.PAST_TIME });
    expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("no permission, for both kinds of booking", async () => {
    mockPermission.mockResolvedValue({ status: "denied" });
    const future = new Date(Date.now() + ONE_MINUTE_MS);
    await expect(scheduleNotification(future, CONTENT)).resolves.toMatchObject({
      refusal: BOOKING_REFUSAL.NO_PERMISSION,
    });
    await expect(scheduleRecurringNotification(6, 30, CONTENT)).resolves.toMatchObject({
      refusal: BOOKING_REFUSAL.NO_PERMISSION,
    });
    mockPermission.mockResolvedValue({ status: "granted" });
  });

  it("a library error, which it keeps", async () => {
    const error = Object.assign(new Error("limit"), { code: "ERR_NOTIFICATIONS" });
    mockScheduleNotificationAsync.mockRejectedValueOnce(error).mockRejectedValueOnce(error);

    const future = new Date(Date.now() + ONE_MINUTE_MS);
    await expect(scheduleNotification(future, CONTENT)).resolves.toMatchObject({
      success: false,
      refusal: BOOKING_REFUSAL.SYSTEM_ERROR,
      error,
    });
    await expect(scheduleRecurringNotification(6, 30, CONTENT)).resolves.toMatchObject({
      success: false,
      refusal: BOOKING_REFUSAL.SYSTEM_ERROR,
      error,
    });
  });
});
