import { formatInTimeZone } from "date-fns-tz";

import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { SCREENSHOT_SCREENS, SCREENSHOT_STAGE } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { SCREENSHOT_NOW_MS, pinScreenshotMoment, screenshotNow } from "@/screenshot-mode/clock";
import { SETTLE_MS, installScreenshotRouter } from "@/screenshot-mode/router";
import { formatReadyLine } from "@/screenshot-mode/readyLine";
import { RANG_FOR_MS } from "@/screenshot-mode/seedRingingAlarm";
import { SCREENSHOT_ALARM_ID } from "@/screenshot-mode/shotAlarm";
import { PINNED_CLOCK, iosStatusTime } from "@/screenshot-mode/statusClock";
import { useAlarmStore } from "@/stores/alarm";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useScreenshotStore } from "@/stores/screenshotStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";

import { SHOTS, parseShots } from "../../../scripts/screenshots/shots";

// The Bun scripts use .ts import paths, so they are required: tsc skips them.
/* eslint-disable @typescript-eslint/no-require-imports */
const { captureRequest, shotRequest } = require("../../../scripts/screenshots/capture/request");
const { SCREENS } = require("../../../scripts/screenshots/screenshot-plan");
const { ADB, readyLineOf } = require("../../../scripts/screenshots/capture/android-adb");
/* eslint-enable @typescript-eslint/no-require-imports */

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

// The day a scenario shot fetches; its Fajr is when a scenario's alarm rings.
const DAY: DayPrayerTimes = {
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

const LOOK = { locale: AppLocale.EN, theme: "light" } as const;

type Link = { name: string; url: string; token: string; screen: string };
const plan: Record<string, { seed: string | null }> = SCREENS;

// Every link the capture scripts send: each shot and each app plan screen.
const appScreen = (screen: string) =>
  (SCREENSHOT_SCREENS as readonly string[]).includes(screen) && plan[screen].seed !== null;
const LINKS: Link[] = [
  ...parseShots(SHOTS).map((shot) => ({ name: `shot ${shot.id}`, ...shotRequest(shot, LOOK) })),
  ...Object.keys(plan)
    .filter(appScreen)
    .map((screen) => ({ name: `screen ${screen}`, ...captureRequest({ ...LOOK, screen }) })),
];

// The screen's moment as HH:mm where it is set: a ringing alarm's own time a
// minute on, else the app's pinned clock.
const contentTime = () => {
  const alarm = useAlarmStore.getState().scheduledAlarms[SCREENSHOT_ALARM_ID];
  if (alarm?.prayerMoment) {
    const { at, timezone } = alarm.prayerMoment;
    return formatInTimeZone(at + RANG_FOR_MS, timezone, "HH:mm");
  }
  const now = screenshotNow();
  if (now === null) throw new Error("the shot pinned no moment");
  const { timezone } = useLocationStore.getState().locationDetails;
  return formatInTimeZone(now, timezone, "HH:mm");
};

beforeEach(() => {
  jest.useFakeTimers();
  usePrayerTimesStore.setState({
    todayTimings: null,
    loadPrayerTimesAtCurrentPlace: async () => {
      usePrayerTimesStore.setState({ todayTimings: DAY });
      return true;
    },
  });
});
afterEach(() => {
  jest.useRealTimers();
  pinScreenshotMoment(SCREENSHOT_NOW_MS);
  useScreenshotStore.getState().reset();
});

describe("the status bar's clock", () => {
  it("covers every link the capture scripts send", () => {
    expect(LINKS.length).toBeGreaterThan(parseShots(SHOTS).length);
  });

  it.each(LINKS)("shows the moment $name is drawn from", async ({ url, token, screen }) => {
    mockUrl = url;
    installScreenshotRouter();
    await jest.advanceTimersByTimeAsync(SETTLE_MS + 100);

    const shot = useScreenshotStore.getState();
    expect(shot).toMatchObject({ token, screen });
    expect(shot.clock).toBe(contentTime());
  });

  // iOS reads the ready file's clock; Android reads the ready log line's.
  it.each(LINKS)("is what both drivers set for $name", async ({ url, token }) => {
    mockUrl = url;
    installScreenshotRouter();
    await jest.advanceTimersByTimeAsync(SETTLE_MS + 100);

    const clock = useScreenshotStore.getState().clock ?? undefined;
    const line = formatReadyLine({ token, stage: SCREENSHOT_STAGE.READY, clock });
    const fromLog = readyLineOf(line, token)?.clock ?? PINNED_CLOCK;
    expect(iosStatusTime(clock ?? PINNED_CLOCK)).toBe(iosStatusTime(contentTime()));
    expect(ADB.demoClock(fromLog)).toEqual(ADB.demoClock(contentTime()));
  });
});
