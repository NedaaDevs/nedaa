import { SCREENSHOT_ALARM_TASK, SCREENSHOT_SCENARIO } from "@/constants/Screenshot";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { router as expoRouter } from "expo-router";
import { ScheduledAlarmType } from "@/enums/alarm";
import { SCREENSHOT_NOW_MS, pinScreenshotMoment, screenshotNow } from "@/screenshot-mode/clock";
import { installScreenshotRouter } from "@/screenshot-mode/router";
import { scenarioMoment } from "@/screenshot-mode/scenarios";
import { SCREENSHOT_ALARM_ID } from "@/screenshot-mode/shotAlarm";
import { useAlarmStore } from "@/stores/alarm";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useScreenshotStore } from "@/stores/screenshotStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { formatInTimeZone } from "date-fns-tz";

let mockUrl = "";

jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));
jest.mock("@/screenshot-mode/launchShotUrl", () => ({ launchShotUrl: () => mockUrl }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("expo-linking", () => ({
  getInitialURL: jest.fn(),
  addEventListener: () => ({ remove: jest.fn() }),
}));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));

const RAMADAN_DAY: DayPrayerTimes = {
  date: 20270228,
  timezone: "Europe/Istanbul",
  timings: {
    [PRAYER_ID.FAJR]: "2027-02-28T03:05:00.000Z",
    [PRAYER_ID.DHUHR]: "2027-02-28T10:20:00.000Z",
    [PRAYER_ID.ASR]: "2027-02-28T13:25:00.000Z",
    [PRAYER_ID.MAGHRIB]: "2027-02-28T15:20:00.000Z",
    [PRAYER_ID.ISHA]: "2027-02-28T16:45:00.000Z",
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: "2027-02-28T04:35:00.000Z",
  } as DayPrayerTimes["otherTimings"],
};

// The fetch records what the API applied; here, the settings it was asked for.
const recordApplied = () => {
  const asked = useProviderSettingsStore.getState().getCurrentSettings();
  useProviderSettingsStore.setState({ inEffect: asked ?? null });
};
const load = jest.fn(async () => {
  usePrayerTimesStore.setState({ todayTimings: RAMADAN_DAY });
  recordApplied();
  return true;
});

const open = async (url: string) => {
  mockUrl = url;
  installScreenshotRouter();
  await jest.advanceTimersByTimeAsync(1000);
};

beforeEach(() => {
  jest.useFakeTimers();
  load.mockReset();
  load.mockImplementation(async () => {
    usePrayerTimesStore.setState({ todayTimings: RAMADAN_DAY });
    recordApplied();
    return true;
  });
  usePrayerTimesStore.setState({ todayTimings: null, loadPrayerTimesAtCurrentPlace: load });
});
afterEach(() => {
  jest.useRealTimers();
  pinScreenshotMoment(SCREENSHOT_NOW_MS);
  useScreenshotStore.getState().reset();
});

describe("a shot set in a scenario", () => {
  it("opens in the scenario's city on its day, and reports its clock", async () => {
    await open(
      "nedaa://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-2h14m&scenario=ramadan-day"
    );

    expect(screenshotNow()?.getTime()).toBe(scenarioMoment(SCREENSHOT_SCENARIO.RAMADAN_DAY));
    expect(useLocationStore.getState().localizedLocation.city).toBe("Istanbul");
    expect(load).toHaveBeenCalled();
    expect(useScreenshotStore.getState().clock).toBe("17:55");
  });

  it("rings the alarm at that day's Fajr, with the clock a minute on", async () => {
    await open(
      "nedaa://screenshot/reliable-alarms?locale=en&seed=fajr-ringing&scenario=ramadan-day"
    );

    const alarm = useAlarmStore.getState().scheduledAlarms[SCREENSHOT_ALARM_ID];
    expect(alarm?.prayerMoment).toEqual({
      at: Date.parse(RAMADAN_DAY.timings[PRAYER_ID.FAJR]),
      timezone: "Europe/Istanbul",
    });
    expect(useScreenshotStore.getState().clock).toBe("06:06");
  });

  it("announces a ringing alarm's own time a minute on, with no scenario", async () => {
    // The preset rings at 04:23 in Riyadh.
    await open("nedaa://screenshot/reliable-alarms?locale=en&seed=fajr-ringing");

    expect(useScreenshotStore.getState().screen).toBe("reliable-alarms");
    expect(useScreenshotStore.getState().clock).toBe("04:24");
  });

  it("opens nothing when the scenario's day has no prayer times", async () => {
    load.mockImplementationOnce(async () => false);
    await open(
      "nedaa://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-2h14m&scenario=ordinary-day"
    );

    expect(useScreenshotStore.getState().screen).toBeNull();
  });

  it("opens nothing when the fetch fails over another day's stored times", async () => {
    load.mockImplementationOnce(async () => {
      usePrayerTimesStore.setState({ todayTimings: RAMADAN_DAY });
      recordApplied();
      return false;
    });
    await open(
      "nedaa://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-2h14m&scenario=ordinary-day"
    );

    expect(useScreenshotStore.getState().screen).toBeNull();
  });

  it("opens nothing when the fetch throws", async () => {
    load.mockImplementationOnce(async () => {
      usePrayerTimesStore.setState({ todayTimings: RAMADAN_DAY });
      recordApplied();
      throw new Error("offline");
    });
    await open(
      "nedaa://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-2h14m&scenario=ordinary-day"
    );

    expect(useScreenshotStore.getState().screen).toBeNull();
  });

  it("loads a preset city's day over another city's stored times", async () => {
    usePrayerTimesStore.setState({ todayTimings: { ...RAMADAN_DAY, timezone: "Asia/Riyadh" } });
    await open("nedaa://screenshot/prayer-times?locale=en&seed=istanbul-dhuhr");

    expect(useLocationStore.getState().localizedLocation.city).toBe("Istanbul");
    expect(load).toHaveBeenCalled();
    expect(useScreenshotStore.getState().screen).toBe("prayer-times");
    expect(useScreenshotStore.getState().clock).toBe("10:46");
  });

  it("opens nothing when a preset city's day fails to load", async () => {
    usePrayerTimesStore.setState({ todayTimings: { ...RAMADAN_DAY, timezone: "Asia/Riyadh" } });
    load.mockImplementationOnce(async () => false);
    await open("nedaa://screenshot/prayer-times?locale=en&seed=istanbul-dhuhr");

    expect(useScreenshotStore.getState().screen).toBeNull();
  });

  it("keeps a shot with no scenario on its preset's moment and city", async () => {
    await open("nedaa://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-2h14m");

    expect(screenshotNow()?.getTime()).toBe(SCREENSHOT_NOW_MS);
    expect(useLocationStore.getState().localizedLocation.city).toBe("Makkah");
    expect(useScreenshotStore.getState().clock).toBe("10:46");
  });
});

describe("a shot over a stored day", () => {
  const MAKKAH_SHOT = "nedaa://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-2h14m";
  // Riyadh's day reads as Makkah's: the two share one time zone.
  const SAUDI_DAY: DayPrayerTimes = {
    ...RAMADAN_DAY,
    timezone: "Asia/Riyadh",
    date: Number(formatInTimeZone(SCREENSHOT_NOW_MS, "Asia/Riyadh", "yyyyMMdd")),
  };
  const loadSaudiDay = async () => {
    usePrayerTimesStore.setState({ todayTimings: SAUDI_DAY });
    return true;
  };

  it("loads Makkah's day over a stored day of another city in its time zone", async () => {
    await open("nedaa://screenshot/prayer-times?locale=en&seed=istanbul-dhuhr");
    usePrayerTimesStore.setState({ todayTimings: SAUDI_DAY });
    load.mockClear();

    await open(MAKKAH_SHOT);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps the day it loaded for the same city and date", async () => {
    load.mockImplementation(loadSaudiDay);
    await open(MAKKAH_SHOT);
    load.mockClear();

    await open(MAKKAH_SHOT);

    expect(load).not.toHaveBeenCalled();
    expect(useScreenshotStore.getState().screen).toBe("prayer-times");
  });

  it("loads again when an earlier scenario left its own day", async () => {
    load.mockImplementation(loadSaudiDay);
    await open(MAKKAH_SHOT);
    usePrayerTimesStore.setState({ todayTimings: { ...SAUDI_DAY, date: 20270228 } });
    load.mockClear();

    await open(MAKKAH_SHOT);

    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("an alarm shot", () => {
  const replace = jest.mocked(expoRouter.replace);
  beforeEach(() => replace.mockClear());

  it.each([
    ["reliable-alarms", undefined],
    ["alarm-challenge", SCREENSHOT_ALARM_TASK.OPEN],
  ])("opens %s on the alarm it leaves ringing", async (screen, task) => {
    await open(`nedaa://screenshot/${screen}?locale=en&seed=fajr-ringing`);

    expect(useAlarmStore.getState().scheduledAlarms[SCREENSHOT_ALARM_ID]).toBeDefined();
    expect(replace).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: { alarmId: SCREENSHOT_ALARM_ID, alarmType: ScheduledAlarmType.FAJR, task },
      })
    );
  });
});
