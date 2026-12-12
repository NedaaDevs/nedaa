import { AppMode } from "@/enums/app";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { useAppStore } from "@/stores/app";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { buildAlarmLook, lookDays, registerAlarmLookSync } from "@/utils/alarmLook";

const mockSetAlarmLook = jest.fn();
jest.mock("expo-alarm", () => ({
  setAlarmLook: (...args: unknown[]) => mockSetAlarmLook(...args),
}));

jest.mock("@/stores/app", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  return { useAppStore: create(() => ({ mode: "system", locale: "en" })) };
});

jest.mock("@/stores/prayerTimes", () => {
  const { create } = jest.requireActual<typeof import("zustand")>("zustand");
  return {
    usePrayerTimesStore: create(() => ({
      yesterdayTimings: null,
      todayTimings: null,
      tomorrowTimings: null,
      twoWeeksTimings: null,
      loadingTimes: false,
    })),
  };
});

const day = (date: string): DayPrayerTimes => {
  const iso = (time: string) => `${date}T${time}:00.000Z`;
  return {
    date: Number(date.replaceAll("-", "")),
    timezone: "UTC",
    timings: {
      [PRAYER_ID.FAJR]: iso("04:30"),
      [PRAYER_ID.DHUHR]: iso("12:00"),
      [PRAYER_ID.ASR]: iso("15:20"),
      [PRAYER_ID.MAGHRIB]: iso("18:05"),
      [PRAYER_ID.ISHA]: iso("19:25"),
    },
    otherTimings: { [OTHER_TIMING.SUNRISE]: iso("05:50") } as DayPrayerTimes["otherTimings"],
  };
};
const ms = (instant: string) => new Date(`${instant}:00.000Z`).getTime();

describe("alarm look for native code", () => {
  it("takes yesterday and the two weeks once each, in date order", () => {
    const [d1, d2, d3] = [day("2026-09-22"), day("2026-09-23"), day("2026-09-24")];
    const days = lookDays({
      yesterdayTimings: d1,
      todayTimings: d2,
      tomorrowTimings: d3,
      twoWeeksTimings: [d3, d2],
    });

    expect(days.map((d) => d.date)).toEqual([20260922, 20260923, 20260924]);
  });

  it("falls back to today and tomorrow without the two weeks", () => {
    const days = lookDays({
      yesterdayTimings: null,
      todayTimings: day("2026-09-23"),
      tomorrowTimings: day("2026-09-24"),
      twoWeeksTimings: null,
    });

    expect(days.map((d) => d.date)).toEqual([20260923, 20260924]);
  });

  it("sends the mode and the lit spans as flat moments", () => {
    const look = buildAlarmLook(AppMode.ADAPTIVE, [day("2026-09-23")]);

    expect(look).toEqual({
      mode: AppMode.ADAPTIVE,
      from: ms("2026-09-23T04:30"),
      until: ms("2026-09-24T04:30"),
      light: [ms("2026-09-23T04:30"), ms("2026-09-23T18:05")],
    });
  });

  it("sends empty spans before any times are stored", () => {
    expect(buildAlarmLook(AppMode.DARK, [])).toEqual({
      mode: AppMode.DARK,
      from: 0,
      until: 0,
      light: [],
    });
  });

  it("saves now, on a mode change and on new times, not on other changes", () => {
    mockSetAlarmLook.mockClear();
    registerAlarmLookSync();
    expect(mockSetAlarmLook).toHaveBeenCalledTimes(1);

    useAppStore.setState({ mode: AppMode.DARK });
    expect(mockSetAlarmLook).toHaveBeenCalledTimes(2);
    expect(mockSetAlarmLook).toHaveBeenLastCalledWith(AppMode.DARK, 0, 0, []);

    useAppStore.setState({ locale: "ar" } as never);
    usePrayerTimesStore.setState({ loadingTimes: true });
    expect(mockSetAlarmLook).toHaveBeenCalledTimes(2);

    usePrayerTimesStore.setState({ todayTimings: day("2026-09-23") });
    expect(mockSetAlarmLook).toHaveBeenCalledTimes(3);
    expect(mockSetAlarmLook.mock.calls[2][3]).toEqual([
      ms("2026-09-23T04:30"),
      ms("2026-09-23T18:05"),
    ]);
  });

  it("subscribes once however often it is registered", () => {
    registerAlarmLookSync();
    mockSetAlarmLook.mockClear();

    useAppStore.setState({ mode: AppMode.LIGHT });

    expect(mockSetAlarmLook).toHaveBeenCalledTimes(1);
  });
});
