import { ATHKAR_TYPE } from "@/constants/Athkar";
import { PRAYER_ID } from "@/constants/Prayer";
import {
  athkarPeriodHref,
  currentAthkarDay,
  currentAthkarPeriod,
  parseOpenedPeriod,
} from "@/utils/athkarPeriod";
import { athkarPeriodAt, isAthkarPeriod } from "@/utils/athkarPeriodRule";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { DayPrayerTimes } from "@/types/prayerTimes";

jest.mock("@/stores/prayerTimes", () => {
  const state: Record<string, unknown> = {};
  return {
    usePrayerTimesStore: {
      getState: () => state,
      setState: (s: object) => Object.assign(state, s),
    },
  };
});
jest.mock("@/stores/location", () => {
  const state = { locationDetails: { timezone: "Asia/Riyadh" } };
  return { __esModule: true, default: { getState: () => state } };
});

const ZONE = "+03:00";
const at = (date: string, time: string) => new Date(`${date}T${time}:00${ZONE}`);

// A Makkah day: only Fajr and Asr decide the period; the rest are filler.
const day = (date: string, fajr: string, asr: string): DayPrayerTimes => ({
  date: Number(date.replaceAll("-", "")),
  timezone: "Asia/Riyadh",
  timings: {
    fajr: `${date}T${fajr}:00${ZONE}`,
    dhuhr: `${date}T12:15:00${ZONE}`,
    asr: `${date}T${asr}:00${ZONE}`,
    maghrib: `${date}T17:40:00${ZONE}`,
    isha: `${date}T19:10:00${ZONE}`,
  },
  otherTimings: {} as DayPrayerTimes["otherTimings"],
});

const YESTERDAY = day("2026-12-09", "05:20", "15:21");
const TODAY = day("2026-12-10", "05:21", "15:22");
const TOMORROW = day("2026-12-11", "05:22", "15:22");
const DAYS = [YESTERDAY, TODAY, TOMORROW];

describe("athkarPeriodAt", () => {
  it("keeps the morning past noon, until Asr", () => {
    const now = athkarPeriodAt(at("2026-12-10", "12:05"), DAYS, "Asia/Riyadh");

    expect(now.period).toBe(ATHKAR_TYPE.MORNING);
    expect(now.next).toEqual({ period: ATHKAR_TYPE.EVENING, at: at("2026-12-10", "15:22") });
  });

  it("opens the evening at Asr itself", () => {
    const now = athkarPeriodAt(at("2026-12-10", "15:22"), DAYS, "Asia/Riyadh");

    expect(now.period).toBe(ATHKAR_TYPE.EVENING);
    expect(now.next).toEqual({ period: ATHKAR_TYPE.MORNING, at: at("2026-12-11", "05:22") });
  });

  it("keeps the evening past midnight, until Fajr", () => {
    const now = athkarPeriodAt(at("2026-12-10", "03:00"), DAYS, "Asia/Riyadh");

    expect(now.period).toBe(ATHKAR_TYPE.EVENING);
    expect(now.next).toEqual({ period: ATHKAR_TYPE.MORNING, at: at("2026-12-10", "05:21") });
  });

  it("opens the morning at Fajr itself", () => {
    const now = athkarPeriodAt(at("2026-12-10", "05:21"), DAYS, "Asia/Riyadh");

    expect(now.period).toBe(ATHKAR_TYPE.MORNING);
    expect(now.next?.period).toBe(ATHKAR_TYPE.EVENING);
  });

  it("names no next start when tomorrow's times are missing", () => {
    const now = athkarPeriodAt(at("2026-12-10", "20:00"), [YESTERDAY, TODAY, null], "Asia/Riyadh");

    expect(now).toEqual({ period: ATHKAR_TYPE.EVENING, day: 20261210, next: null });
  });

  it("keeps the evening through the night when tomorrow's times are missing", () => {
    const now = athkarPeriodAt(at("2026-12-11", "01:00"), [YESTERDAY, TODAY, null], "Asia/Riyadh");

    expect(now).toEqual({ period: ATHKAR_TYPE.EVENING, day: 20261210, next: null });
  });

  it("falls back to the clock once the missing day's Fajr would have passed", () => {
    const now = athkarPeriodAt(at("2026-12-11", "10:00"), [YESTERDAY, TODAY, null], "Asia/Riyadh");

    expect(now).toEqual({ period: ATHKAR_TYPE.MORNING, day: 20261211, next: null });
  });

  it("falls back to the clock on times days out of date", () => {
    const now = athkarPeriodAt(at("2026-12-14", "10:00"), DAYS, "Asia/Riyadh");

    expect(now).toEqual({ period: ATHKAR_TYPE.MORNING, day: 20261214, next: null });
  });

  it("reads tomorrow's Fajr when today's times have all passed", () => {
    const now = athkarPeriodAt(at("2026-12-11", "04:00"), [null, TODAY, TOMORROW], "Asia/Riyadh");

    expect(now.period).toBe(ATHKAR_TYPE.EVENING);
    expect(now.next).toEqual({ period: ATHKAR_TYPE.MORNING, at: at("2026-12-11", "05:22") });
  });

  it("opens the evening when the only times ahead start with tomorrow's Fajr", () => {
    const now = athkarPeriodAt(at("2026-12-10", "22:00"), [null, null, TOMORROW], "Asia/Riyadh");

    expect(now.period).toBe(ATHKAR_TYPE.EVENING);
    expect(now.day).toBe(20261210);
  });

  it.each([
    ["11:59", ATHKAR_TYPE.MORNING],
    ["12:00", ATHKAR_TYPE.EVENING],
  ] as const)("falls back to the clock at %s when there are no prayer times", (time, period) => {
    const now = athkarPeriodAt(at("2026-12-10", time), [null, null, null], "Asia/Riyadh");

    expect(now).toEqual({ period, day: 20261210, next: null });
  });

  // High latitudes can leave a day without a Fajr or an Asr.
  it.each([
    [PRAYER_ID.ASR, "11:00", ATHKAR_TYPE.MORNING],
    [PRAYER_ID.ASR, "16:00", ATHKAR_TYPE.EVENING],
    [PRAYER_ID.FAJR, "03:00", ATHKAR_TYPE.MORNING],
    [PRAYER_ID.FAJR, "12:00", ATHKAR_TYPE.EVENING],
  ] as const)("splits a day with no %s at its noon: %s is %s", (prayer, time, period) => {
    const missing = { ...TODAY, timings: { ...TODAY.timings, [prayer]: "" } };
    const now = athkarPeriodAt(
      at("2026-12-10", time),
      [YESTERDAY, missing, TOMORROW],
      "Asia/Riyadh"
    );

    expect(now.period).toBe(period);
    expect(now.day).toBe(20261210);
  });

  it("names the next start after a day split at noon", () => {
    const missing = { ...TODAY, timings: { ...TODAY.timings, asr: "not a time" } };
    const now = athkarPeriodAt(
      at("2026-12-10", "16:00"),
      [YESTERDAY, missing, TOMORROW],
      "Asia/Riyadh"
    );

    expect(now.next).toEqual({ period: ATHKAR_TYPE.MORNING, at: at("2026-12-11", "05:22") });
  });
});

// Progress, completion and the streak are kept under the day the period opened.
describe("the day a period belongs to", () => {
  it.each([
    ["2026-12-10", "03:00", 20261209],
    ["2026-12-10", "05:21", 20261210],
    ["2026-12-10", "12:05", 20261210],
    ["2026-12-10", "15:22", 20261210],
    ["2026-12-10", "23:59", 20261210],
    ["2026-12-11", "01:00", 20261210],
    ["2026-12-11", "05:22", 20261211],
  ])("puts %s %s under %i", (date, time, day) => {
    expect(athkarPeriodAt(at(date, time), DAYS, "Asia/Riyadh").day).toBe(day);
  });

  it("falls back to the clock when every stored start is days ahead", () => {
    const now = athkarPeriodAt(at("2026-12-05", "10:00"), DAYS, "Asia/Riyadh");

    expect(now).toEqual({ period: ATHKAR_TYPE.MORNING, day: 20261205, next: null });
  });

  it("keeps the evening before the first stored Fajr within a day of its Asr", () => {
    const now = athkarPeriodAt(at("2026-12-08", "22:00"), DAYS, "Asia/Riyadh");

    expect(now.period).toBe(ATHKAR_TYPE.EVENING);
    expect(now.day).toBe(20261208);
  });

  it("puts the night before the first known Fajr under the day before it", () => {
    const now = athkarPeriodAt(at("2026-12-11", "02:00"), [null, null, TOMORROW], "Asia/Riyadh");

    expect(now.day).toBe(20261210);
  });
});

describe("currentAthkarPeriod", () => {
  afterEach(() => jest.useRealTimers());

  beforeEach(() =>
    usePrayerTimesStore.setState({
      yesterdayTimings: YESTERDAY,
      todayTimings: TODAY,
      tomorrowTimings: TOMORROW,
    })
  );

  // Past noon and before Asr, where the clock rule would say evening.
  it("reads the stored prayer times", () => {
    jest.useFakeTimers({ now: at("2026-12-10", "12:30") });

    expect(currentAthkarPeriod()).toBe(ATHKAR_TYPE.MORNING);
  });

  it("keeps the night under the evening's day", () => {
    jest.useFakeTimers({ now: at("2026-12-11", "01:00") });

    expect(currentAthkarDay()).toBe(20261210);
  });
});

describe("isAthkarPeriod", () => {
  it.each([
    [ATHKAR_TYPE.MORNING, true],
    [ATHKAR_TYPE.EVENING, true],
    [ATHKAR_TYPE.ALL, false],
    ["noon", false],
    [undefined, false],
  ])("reads %s as a period: %s", (value, expected) => {
    expect(isAthkarPeriod(value)).toBe(expected);
  });
});

describe("the link that opens a period", () => {
  it("names the period and the tap that asked for it", () => {
    expect(athkarPeriodHref(ATHKAR_TYPE.EVENING, "athkar-evening@1")).toEqual({
      pathname: "/athkar",
      params: { period: ATHKAR_TYPE.EVENING, opened: "athkar-evening@1" },
    });
  });

  it("reads the period and the tap back", () => {
    expect(parseOpenedPeriod({ period: ATHKAR_TYPE.MORNING, opened: "tap" })).toEqual({
      period: ATHKAR_TYPE.MORNING,
      key: "tap",
    });
  });

  it.each([
    [{}],
    [{ period: ATHKAR_TYPE.MORNING }],
    [{ opened: "tap" }],
    [{ period: ATHKAR_TYPE.ALL, opened: "tap" }],
    [{ period: [ATHKAR_TYPE.MORNING], opened: "tap" }],
  ])("opens no period from %j", (params) => {
    expect(parseOpenedPeriod(params)).toBeNull();
  });
});
