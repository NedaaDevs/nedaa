import { ScheduledAlarmType } from "@/enums/alarm";
import { useAlarmStore } from "@/stores/alarm";
import { argsOf, nativeResults, resetNativeLog } from "@/test-helpers/expoAlarmLog";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";

jest.mock("expo-alarm", () => jest.requireActual("@/test-helpers/expoAlarmLog").expoAlarmLogModule);
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));

const ALARM_ID = "11111111-1111-4111-8111-111111111111";

const saveRinging = () =>
  useAlarmStore.setState({
    scheduledAlarms: {
      [ALARM_ID]: {
        alarmId: ALARM_ID,
        alarmType: ScheduledAlarmType.FAJR,
        title: ScheduledAlarmType.FAJR,
        triggerTime: Date.now() - 60_000,
        liveActivityId: null,
        snoozeCount: 0,
      },
    },
  });

beforeEach(() => {
  resetNativeLog();
  resetMemoryKv();
  saveRinging();
});

describe("completeAlarm while the challenge read is held", () => {
  it("records the completion before the read answers", async () => {
    nativeResults.getPendingChallenge = () => new Promise(() => undefined);

    void useAlarmStore.getState().completeAlarm(ALARM_ID);
    await Promise.resolve();

    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    // The cancels wait for the owner read; the completion did not.
    expect(argsOf("cancelAlarm")).toEqual([]);
  });
});

describe("completeAlarm when the challenge read fails", () => {
  it.each([
    [
      "rejects",
      () => {
        return Promise.reject(new Error("native"));
      },
    ],
    [
      "throws",
      () => {
        throw new Error("native");
      },
    ],
  ])("records the completion once when the read %s", async (_how, read) => {
    nativeResults.getPendingChallenge = read;

    await useAlarmStore.getState().completeAlarm(ALARM_ID);

    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
    expect(argsOf("cancelAlarm")).toEqual([[ALARM_ID]]);
    expect(useAlarmStore.getState().scheduledAlarms[ALARM_ID]).toBeUndefined();
  });

  it("records the completion once when the read answers", async () => {
    nativeResults.getPendingChallenge = null;

    await useAlarmStore.getState().completeAlarm(ALARM_ID);

    expect(argsOf("markAlarmCompleted")).toEqual([[ALARM_ID]]);
  });
});
