import { renderHook } from "@testing-library/react-native";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import { PRAYER_ID } from "@/constants/Prayer";
import { useAthkarNextLine } from "@/hooks/useAthkarNextLine";
import i18n from "@/localization/i18n";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import type { AthkarPeriod } from "@/utils/athkarPeriodRule";

const ZONE = "+03:00";
const at = (date: string, time: string) => new Date(`${date}T${time}:00${ZONE}`);

let mockNow = at("2026-12-10", "12:05");
jest.mock("@/hooks/useMinuteClock", () => ({ useMinuteClock: () => mockNow }));

const mockTimes: Record<string, DayPrayerTimes | null> = {};
jest.mock("@/stores/prayerTimes", () => {
  const use = (select: (state: object) => unknown) => select(mockTimes);
  return { usePrayerTimesStore: Object.assign(use, { getState: () => mockTimes }) };
});
jest.mock("@/stores/location", () => {
  const state = { locationDetails: { timezone: "Asia/Riyadh" } };
  const use = (select: (s: typeof state) => unknown) => select(state);
  return { __esModule: true, useLocationStore: use, default: { getState: () => state } };
});

// A Makkah day: only Fajr and Asr decide the period.
const day = (date: string, fajr: string, asr: string): DayPrayerTimes => ({
  date: Number(date.replaceAll("-", "")),
  timezone: "Asia/Riyadh",
  timings: {
    [PRAYER_ID.FAJR]: `${date}T${fajr}:00${ZONE}`,
    [PRAYER_ID.DHUHR]: `${date}T12:15:00${ZONE}`,
    [PRAYER_ID.ASR]: `${date}T${asr}:00${ZONE}`,
    [PRAYER_ID.MAGHRIB]: `${date}T17:40:00${ZONE}`,
    [PRAYER_ID.ISHA]: `${date}T19:10:00${ZONE}`,
  },
  otherTimings: {} as DayPrayerTimes["otherTimings"],
});

const t = i18n.t.bind(i18n);

describe("useAthkarNextLine", () => {
  beforeEach(() => {
    Object.assign(mockTimes, {
      yesterdayTimings: day("2026-12-09", "05:20", "15:21"),
      todayTimings: day("2026-12-10", "05:21", "15:22"),
      tomorrowTimings: day("2026-12-11", "05:22", "15:22"),
    });
  });

  it("names the evening past noon, while the morning runs to Asr", async () => {
    mockNow = at("2026-12-10", "12:05");
    const { result } = await renderHook(() => useAthkarNextLine(ATHKAR_TYPE.MORNING));

    expect(result.current).toBe(t("athkar.done.nextEvening"));
  });

  it("names the morning from Asr on", async () => {
    mockNow = at("2026-12-10", "15:22");
    const { result } = await renderHook(() => useAthkarNextLine(ATHKAR_TYPE.EVENING));

    expect(result.current).toBe(t("athkar.done.nextMorning"));
  });

  it("moves on when the clock crosses the boundary", async () => {
    mockNow = at("2026-12-10", "15:21");
    let shown: AthkarPeriod = ATHKAR_TYPE.MORNING;
    const { result, rerender } = await renderHook(() => useAthkarNextLine(shown));
    mockNow = at("2026-12-10", "15:22");
    shown = ATHKAR_TYPE.EVENING;
    await rerender({});

    expect(result.current).toBe(t("athkar.done.nextMorning"));
  });

  it("says nothing without prayer times, when the period goes by the clock", async () => {
    Object.assign(mockTimes, { yesterdayTimings: null, todayTimings: null, tomorrowTimings: null });
    const { result } = await renderHook(() => useAthkarNextLine(ATHKAR_TYPE.MORNING));

    expect(result.current).toBeUndefined();
  });

  it("says nothing over a session that is not the current period", async () => {
    // At 07:00 the evening, finished from its tab, has no next line.
    mockNow = at("2026-12-10", "07:00");
    const { result } = await renderHook(() => useAthkarNextLine(ATHKAR_TYPE.EVENING));

    expect(result.current).toBeUndefined();
  });

  it("says nothing when a day without Asr splits at noon", async () => {
    const today = mockTimes.todayTimings as DayPrayerTimes;
    Object.assign(mockTimes, {
      todayTimings: { ...today, timings: { ...today.timings, [PRAYER_ID.ASR]: "" } },
    });
    mockNow = at("2026-12-10", "10:00");
    const { result } = await renderHook(() => useAthkarNextLine(ATHKAR_TYPE.MORNING));

    expect(result.current).toBeUndefined();
  });
});
