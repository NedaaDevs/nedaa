import { renderHook } from "@testing-library/react-native";

import { ALARM_TIMING_MODE, ALARM_TYPE } from "@/constants/Alarm";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { ScheduledAlarmType } from "@/enums/alarm";
import { nextAlarmAt, useAlarmFiresAt } from "@/hooks/useAlarmFiresAt";
import i18n from "@/localization/i18n";
import { useAlarmStore } from "@/stores/alarm";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import type { AlarmType, TimingConfig } from "@/types/alarm";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { scheduleFajrAlarm } from "@/utils/alarmScheduler";
import { deviceTimeZone } from "@/utils/date";

let mockNow = new Date(2026, 8, 24, 22, 0);
jest.mock("@/hooks/useMinuteClock", () => ({ useMinuteClock: () => mockNow }));
// Every native arm succeeds; the ledger lives in memory.
jest.mock(
  "expo-alarm",
  () =>
    new Proxy(
      {},
      {
        get: (_target, name) =>
          name === "__esModule" ? true : (..._args: unknown[]) => Promise.resolve(true),
      }
    )
);
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
// The scheduler arms only for a verified place.
jest.mock("@/utils/timesPlace", () => {
  const { TIMES_PLACE } = jest.requireActual("@/constants/Location");
  return { readTimesPlace: async () => TIMES_PLACE.VERIFIED };
});
jest.mock("@/hooks/useClockTime", () => ({
  useClockTime: () => (time: Date) => ({
    shown: `${time.getHours()}:${String(time.getMinutes()).padStart(2, "0")}`,
    spoken: `spoken ${time.getHours()}:${time.getMinutes()}`,
  }),
}));

/** A stored day in the device's zone, Fajr at 4:30 and Dhuhr at 12:10. */
const day = (date: number): DayPrayerTimes => {
  const at = (hours: number, minutes: number) =>
    new Date(2026, 8, date, hours, minutes).toISOString();
  return {
    date,
    timezone: deviceTimeZone(),
    timings: {
      [PRAYER_ID.FAJR]: at(4, 30),
      [PRAYER_ID.DHUHR]: at(12, 10),
      [PRAYER_ID.ASR]: at(15, 20),
      [PRAYER_ID.MAGHRIB]: at(18, 5),
      [PRAYER_ID.ISHA]: at(19, 25),
    },
    otherTimings: {
      [OTHER_TIMING.SUNRISE]: at(5, 50),
      [OTHER_TIMING.SUNSET]: at(18, 5),
    } as DayPrayerTimes["otherTimings"],
  };
};
// 24 September 2026 is a Thursday, so the 25th is a Friday.
const DAYS = {
  todayTimings: day(24),
  tomorrowTimings: day(25),
  twoWeeksTimings: [day(24), day(25), day(26)],
};

const AT_PRAYER: TimingConfig = { mode: ALARM_TIMING_MODE.AT_PRAYER_TIME, minutesBefore: 0 };
const BEFORE = (minutesBefore: number): TimingConfig => ({
  mode: ALARM_TIMING_MODE.BEFORE_PRAYER_TIME,
  minutesBefore,
});

const read = (type: AlarmType, timing: TimingConfig) =>
  renderHook(() => useAlarmFiresAt(type, timing));

describe("nextAlarmAt", () => {
  it.each([
    ["Fajr at prayer time", ALARM_TYPE.FAJR, AT_PRAYER, new Date(2026, 8, 25, 4, 30)],
    ["Fajr 20 minutes before", ALARM_TYPE.FAJR, BEFORE(20), new Date(2026, 8, 25, 4, 10)],
    ["Friday 45 minutes before", ALARM_TYPE.FRIDAY, BEFORE(45), new Date(2026, 8, 25, 11, 25)],
  ])("rings %s at the scheduler's time", (_name, type, timing, expected) => {
    expect(nextAlarmAt(type, timing, DAYS, mockNow.getTime())).toEqual(expected);
  });

  it("skips a ring already past to the next stored day", () => {
    const morning = new Date(2026, 8, 25, 4, 20).getTime();
    expect(nextAlarmAt(ALARM_TYPE.FAJR, BEFORE(20), DAYS, morning)).toEqual(
      new Date(2026, 8, 26, 4, 10)
    );
  });

  it("is null without a stored day ahead", () => {
    expect(
      nextAlarmAt(
        ALARM_TYPE.FAJR,
        AT_PRAYER,
        { todayTimings: null, tomorrowTimings: null, twoWeeksTimings: null },
        mockNow.getTime()
      )
    ).toBeNull();
  });
});

describe("nextAlarmAt and the scheduler", () => {
  // A rung alarm stays stored; only the future ones are armed.
  const armedFajr = () =>
    Object.values(useAlarmStore.getState().scheduledAlarms)
      .filter(
        ({ alarmType, triggerTime }) =>
          alarmType === ScheduledAlarmType.FAJR && triggerTime > Date.now()
      )
      .map(({ triggerTime }) => triggerTime)
      .sort((a, b) => a - b);
  const planFajr = async (timing: TimingConfig) => {
    useAlarmSettingsStore.setState(({ fajr }) => ({ fajr: { ...fajr, enabled: true, timing } }));
    await scheduleFajrAlarm();
  };

  beforeEach(() => {
    resetMemoryKv();
    useAlarmStore.setState({ scheduledAlarms: {} });
    usePrayerTimesStore.setState(DAYS);
  });
  afterEach(() => jest.useRealTimers());

  // Fajr is 4:30; 30 minutes before rings at 4:00.
  it.each([
    ["after the old ring, skips today", new Date(2026, 8, 24, 4, 10), new Date(2026, 8, 25, 4, 30)],
    [
      "before the old ring, keeps today",
      new Date(2026, 8, 24, 3, 50),
      new Date(2026, 8, 24, 4, 30),
    ],
  ])("pick the same ring on a move to prayer time %s", async (_name, movedAt, expected) => {
    jest.useFakeTimers({ now: new Date(2026, 8, 24, 0, 0) });
    await planFajr(BEFORE(30));
    jest.setSystemTime(movedAt);

    const shown = nextAlarmAt(ALARM_TYPE.FAJR, AT_PRAYER, DAYS, movedAt.getTime());
    await planFajr(AT_PRAYER);

    expect(shown).toEqual(expected);
    expect(armedFajr()[0]).toBe(shown?.getTime());
  });
});

describe("useAlarmFiresAt", () => {
  beforeEach(() => {
    mockNow = new Date(2026, 8, 24, 22, 0);
    usePrayerTimesStore.setState(DAYS);
  });

  it("writes tomorrow's ring with its day, drawn and spoken", async () => {
    const { result } = await read(ALARM_TYPE.FAJR, BEFORE(20));
    const day = i18n.t("alarm.settings.tomorrow");

    expect(result.current?.day).toBe(day);
    expect(result.current?.line).toEqual({
      shown: i18n.t("alarm.settings.firesAt", { day, time: "4:10" }),
      spoken: i18n.t("alarm.settings.firesAt", { day, time: "spoken 4:10" }),
    });
  });

  it("follows a new offset at once", async () => {
    let timing = BEFORE(20);
    const { result, rerender } = await renderHook(() => useAlarmFiresAt(ALARM_TYPE.FAJR, timing));
    timing = BEFORE(90);
    await rerender({});

    expect(result.current?.line.shown).toContain("3:00");
  });

  it("names today for a ring later today", async () => {
    mockNow = new Date(2026, 8, 25, 1, 0);
    const { result } = await read(ALARM_TYPE.FAJR, AT_PRAYER);

    expect(result.current?.line.shown).toContain(i18n.t("alarm.settings.today"));
  });

  it("is null when no stored day has a ring", async () => {
    usePrayerTimesStore.setState({
      todayTimings: null,
      tomorrowTimings: null,
      twoWeeksTimings: [],
    });
    const { result } = await read(ALARM_TYPE.FAJR, AT_PRAYER);

    expect(result.current).toBeNull();
  });
});
