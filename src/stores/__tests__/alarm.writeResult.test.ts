import { ScheduledAlarmType } from "@/enums/alarm";
import { useAlarmStore } from "@/stores/alarm";

// iOS writes answer false when the database refused or failed the write;
// Android's throw, or reject, when its database throws.
const mockCalls: string[] = [];
const mockRefused = new Set<string>();
const mockThrows = new Set<string>();
const mockRejects = new Set<string>();
const mockSyncWrites = new Set(["markAlarmCompleted", "deleteAlarmFromDB"]);

jest.mock(
  "expo-alarm",
  () =>
    new Proxy(
      {},
      {
        get: (_target, name) => {
          if (name === "__esModule") return true;
          const key = String(name);
          return () => {
            mockCalls.push(key);
            if (mockRejects.has(key)) return Promise.reject(new Error(`${key} failed`));
            if (key === "getPendingChallenge") return Promise.resolve(null);
            if (mockThrows.has(key)) throw new Error(`${key} failed`);
            const result = !mockRefused.has(key);
            return mockSyncWrites.has(key) ? result : Promise.resolve(result);
          };
        },
      }
    )
);

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("@/localization/i18n", () => ({
  __esModule: true,
  default: { t: (key: string) => key },
}));
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));
jest.mock("@/stores/alarmSettings", () => ({
  useAlarmSettingsStore: { getState: () => ({ fajr: { snooze: { maxCount: 3 } } }) },
}));

const mockAlarmLog = jest.requireMock<{ alarmLog: Record<"w" | "e", jest.Mock> }>(
  "@/utils/alarmReport"
).alarmLog;

const ALARM_ID = "11111111-1111-4111-8111-111111111111";
const EFFECTS = ["stopAllAlarmEffects", "cancelAllBackups", "endAllLiveActivities"];

// Warnings and errors: a refused write warns, a thrown one logs an error.
const warnings = () =>
  [...mockAlarmLog.w.mock.calls, ...mockAlarmLog.e.mock.calls].map((call: unknown[]) =>
    String(call[1])
  );

beforeEach(async () => {
  mockCalls.length = 0;
  mockRefused.clear();
  mockThrows.clear();
  mockRejects.clear();
  mockAlarmLog.w.mockClear();
  mockAlarmLog.e.mockClear();
  useAlarmStore.setState({ scheduledAlarms: {} });
  await useAlarmStore.getState().scheduleAlarm({
    id: ALARM_ID,
    triggerDate: new Date(Date.now() - 60_000),
    title: "Fajr",
    alarmType: ScheduledAlarmType.FAJR,
  });
  mockCalls.length = 0;
});

const FAILURES = {
  refused: (name: string) => mockRefused.add(name),
  throws: (name: string) => mockThrows.add(name),
};

describe.each(Object.entries(FAILURES))("a completion write that %s", (_how, fail) => {
  it("is logged as not recorded", async () => {
    fail("markAlarmCompleted");
    await useAlarmStore.getState().completeAlarm(ALARM_ID);
    expect(warnings()).toContain(`${ALARM_ID}: completion not recorded`);
  });

  // A backup left armed would ring after the user finished.
  it("still stops every alarm effect and cancels the alarm", async () => {
    fail("markAlarmCompleted");
    await useAlarmStore.getState().completeAlarm(ALARM_ID);
    expect(mockCalls).toEqual(expect.arrayContaining([...EFFECTS, "cancelAlarm"]));
    expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
  });
});

// On Android a database that throws on one write throws on the next too.
describe("a completion whose native calls fail", () => {
  const STOPS = [...EFFECTS, "cancelAlarm"];

  it("still runs every stop when the mark throws and the clear rejects", async () => {
    mockThrows.add("markAlarmCompleted");
    mockRejects.add("clearPendingChallenge");
    await useAlarmStore.getState().completeAlarm(ALARM_ID);
    expect(mockCalls).toEqual(expect.arrayContaining(STOPS));
    expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
    expect(mockAlarmLog.e).toHaveBeenCalledTimes(2);
  });

  it("still cancels the alarm when the backups' cancel rejects", async () => {
    mockRejects.add("cancelAllBackups");
    await useAlarmStore.getState().completeAlarm(ALARM_ID);
    expect(mockCalls).toEqual(expect.arrayContaining(["cancelAlarm", "endAllLiveActivities"]));
    expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
    expect(mockAlarmLog.e).toHaveBeenCalledTimes(1);
  });

  // Sound and backups have only global stops, so they still run; the Live
  // Activity ends with this alarm's own cancel.
  it("ends no other alarm's Live Activity when the challenge read rejects", async () => {
    mockRejects.add("getPendingChallenge");
    await useAlarmStore.getState().completeAlarm(ALARM_ID);
    expect(mockCalls).toEqual(
      expect.arrayContaining([
        "stopAllAlarmEffects",
        "clearPendingChallenge",
        "cancelAllBackups",
        "cancelAlarm",
      ])
    );
    expect(mockCalls).not.toContain("endAllLiveActivities");
    expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
    expect(mockAlarmLog.e).toHaveBeenCalledTimes(1);
  });

  it("logs a snooze's cancel of the replaced alarm that answers false", async () => {
    mockRefused.add("cancelAlarm");
    await useAlarmStore.getState().snoozeAlarm(ALARM_ID, 5);
    expect(warnings()).toContain(`${ALARM_ID}: alarm not cancelled`);
  });

  it("logs a cancel that answers false", async () => {
    mockRefused.add("cancelAlarm");
    await useAlarmStore.getState().completeAlarm(ALARM_ID);
    expect(warnings()).toContain(`${ALARM_ID}: alarm not cancelled`);
    expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
  });
});

describe("a completion write that succeeds", () => {
  it("logs nothing", async () => {
    await useAlarmStore.getState().completeAlarm(ALARM_ID);
    expect(warnings()).toEqual([]);
  });
});

describe.each(Object.entries(FAILURES))(
  "a delete of a cancelled alarm's row that %s",
  (_how, fail) => {
    it("is logged by cancelAlarm", async () => {
      fail("deleteAlarmFromDB");
      await useAlarmStore.getState().cancelAlarm(ALARM_ID);
      expect(warnings()).toContain(`${ALARM_ID}: alarm row not deleted`);
    });

    it("is logged by cancelAlarms", async () => {
      fail("deleteAlarmFromDB");
      await useAlarmStore.getState().cancelAlarms([ALARM_ID]);
      expect(warnings()).toContain(`${ALARM_ID}: alarm row not deleted`);
    });

    // The AlarmKit alarm is gone, so the store must not keep it.
    it("still drops the cancelled alarm from the store", async () => {
      fail("deleteAlarmFromDB");
      await expect(useAlarmStore.getState().cancelAlarms([ALARM_ID])).resolves.toBe(true);
      expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
    });
  }
);
