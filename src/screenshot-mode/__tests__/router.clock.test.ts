import { formatInTimeZone } from "date-fns-tz";

import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import {
  SCREENSHOT_READY_FILE,
  SCREENSHOT_SCREENS,
  SCREENSHOT_STAGE,
  type ScreenshotLocale,
  type ScreenshotScreenKey,
} from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { announceScreenshotReady } from "@/screenshot-mode/announceScreenshotReady";
import { SCREENSHOT_NOW_MS, pinScreenshotMoment, screenshotNow } from "@/screenshot-mode/clock";
import { parseScreenshotDeepLink } from "@/screenshot-mode/parseScreenshotDeepLink";
import { SETTLE_MS, installScreenshotRouter } from "@/screenshot-mode/router";
import { SCREENSHOT_SCENARIOS } from "@/screenshot-mode/scenarios";
import { RANG_FOR_MS } from "@/screenshot-mode/seedRingingAlarm";
import { SCREENSHOT_ALARM_ID } from "@/screenshot-mode/shotAlarm";
import { iosStatusTime } from "@/screenshot-mode/statusClock";
import { useAlarmStore } from "@/stores/alarm";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useScreenshotStore } from "@/stores/screenshotStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";

import { SHOTS, parseShots } from "../../../scripts/screenshots/shots";

// The Bun scripts use .ts import paths, so they are required: tsc skips them.
/* eslint-disable @typescript-eslint/no-require-imports */
const { captureRequest, shotRequest } = require("../../../scripts/screenshots/capture/request");
const { SCREENS, SCREEN_STATE } = require("../../../scripts/screenshots/screenshot-plan");
const { ADB } = require("../../../scripts/screenshots/capture/android-adb");
const { createAndroidDriver } = require("../../../scripts/screenshots/capture/android");
const { createIosDriver } = require("../../../scripts/screenshots/capture/ios");
/* eslint-enable @typescript-eslint/no-require-imports */

let mockUrl = "";
const mockFiles = new Map<string, string>();

jest.mock("expo-file-system", () => ({
  ...jest.requireActual("expo-file-system"),
  Paths: { document: "doc" },
  File: class {
    path: string;
    constructor(dir: string, name: string) {
      this.path = `${dir}/${name}`;
    }
    create() {}
    writeSync(content: string) {
      mockFiles.set(this.path, content);
    }
  },
}));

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

const ORDER = [PRAYER_ID.FAJR, PRAYER_ID.DHUHR, PRAYER_ID.ASR, PRAYER_ID.MAGHRIB, PRAYER_ID.ISHA];
const HOUR_MS = 60 * 60_000;

// The day a link's load returns: one that keeps its scenario's promised next
// prayer an hour ahead, else DAY.
const dayFor = (url: string): DayPrayerTimes => {
  const scenario = parseScreenshotDeepLink(url)?.scenario;
  const next = scenario === undefined ? undefined : SCREENSHOT_SCENARIOS[scenario].next;
  const now = screenshotNow();
  if (next === undefined || now === null) return DAY;
  const at = (offset: number) => new Date(now.getTime() + offset * HOUR_MS).toISOString();
  const promised = ORDER.indexOf(next);
  // Earlier prayers came in an hour or more ago, out of their focus window.
  const offsetOf = (i: number) => (i < promised ? i - promised : i - promised + 1);
  const timings = Object.fromEntries(ORDER.map((id, i) => [id, at(offsetOf(i))]));
  return { ...DAY, timings: timings as DayPrayerTimes["timings"] };
};

const LOOK = { locale: AppLocale.EN, theme: "light" } as const;

type Request = {
  url: string;
  token: string;
  screen: ScreenshotScreenKey;
  locale: ScreenshotLocale;
};
type Link = { name: string; request: Request };
const plan: Record<string, { seed: string | null; state: string }> = SCREENS;

// The shots' links and the store plan's: each app screen it captures, as
// readyCells keeps them. The widget run's scenario links are not here.
const appScreen = (screen: string) =>
  (SCREENSHOT_SCREENS as readonly string[]).includes(screen) &&
  plan[screen].seed !== null &&
  plan[screen].state === SCREEN_STATE.READY;
const LINKS: Link[] = [
  ...parseShots(SHOTS).map((shot) => ({
    name: `shot ${shot.id}`,
    request: shotRequest(shot, LOOK),
  })),
  ...Object.keys(plan)
    .filter(appScreen)
    .map((screen) => ({ name: `screen ${screen}`, request: captureRequest({ ...LOOK, screen }) })),
];

// Opens a link and announces it as the wrapper does once the screen is drawn.
const openShot = async ({ url, token, screen, locale }: Request) => {
  mockUrl = url;
  installScreenshotRouter();
  await jest.advanceTimersByTimeAsync(SETTLE_MS + 100);
  const { clock } = useScreenshotStore.getState();
  const stage = SCREENSHOT_STAGE.READY;
  announceScreenshotReady({ token, screen, locale, stage, ...(clock ? { clock } : {}) });
};

const fakeClock = () => {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
};

const SIM = "SIM-1";
const CONTAINER = "/sim/app";

// The status-bar time the iOS driver sets from the app's ready file.
const iosTime = async (request: Request, warn: (message: string) => void) => {
  const calls: string[][] = [];
  const clock = fakeClock();
  const ready = mockFiles.get(`doc/${SCREENSHOT_READY_FILE}`) ?? null;
  const io = {
    exec: async (_cmd: string, args: readonly string[]) => {
      calls.push([...args]);
      return args.includes("get_app_container") ? `${CONTAINER}\n` : "";
    },
    readText: (file: string) =>
      file === `${CONTAINER}/Documents/${SCREENSHOT_READY_FILE}` ? ready : null,
    record: async () => ({ stop: async () => {} }),
    remove: () => {},
    ...clock,
  };
  await createIosDriver(io, { warn }).waitUntilReady({ serial: SIM }, request, 1_000);
  const override = calls.findLast((args) => args.includes("--time"));
  return override?.at(-1);
};

// The demo-mode clock the Android driver sets from the app's log line.
const androidClock = async (request: Request, log: string, warn: (m: string) => void) => {
  const ran: string[] = [];
  const replies: Record<string, string> = {
    [ADB.packageInfo.join(" ")]: "    pkgFlags=[ DEBUGGABLE HAS_CODE ]\n",
    [ADB.appPid.join(" ")]: "4242",
    [ADB.jsLog("4242").join(" ")]: log,
  };
  const adb = {
    run: async (_serial: string, args: readonly string[]) => {
      ran.push(args.join(" "));
      return replies[args.join(" ")] ?? "";
    },
    bytes: async () => Buffer.alloc(0),
  };
  const driver = createAndroidDriver({ adb, ...fakeClock(), writeFile: async () => {}, warn });
  await driver.waitUntilReady({ serial: "emu-1", name: "emu" }, request, 1_000);
  return ran.findLast((line) => line.includes("-e command clock"));
};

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

// The fetch records what the API applied; here, the settings it was asked for.
const recordApplied = () => {
  const asked = useProviderSettingsStore.getState().getCurrentSettings();
  useProviderSettingsStore.setState({ inEffect: asked ?? null });
};
beforeEach(() => {
  jest.useFakeTimers();
  usePrayerTimesStore.setState({
    todayTimings: null,
    loadPrayerTimesAtCurrentPlace: async () => {
      usePrayerTimesStore.setState({ todayTimings: dayFor(mockUrl) });
      recordApplied();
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
  it("takes the plan's app screens as well as the shots", () => {
    expect(LINKS.length).toBeGreaterThan(parseShots(SHOTS).length);
  });

  it.each(LINKS)("shows the moment $name is drawn from", async ({ request }) => {
    await openShot(request);

    const shot = useScreenshotStore.getState();
    expect(shot).toMatchObject({ token: request.token, screen: request.screen });
    expect(shot.clock).toBe(contentTime());
  });

  // Each driver reads what the app wrote: iOS the ready file, Android the log.
  it.each(LINKS)("is what both drivers set for $name", async ({ request }) => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    let lines = "";
    try {
      await openShot(request);
      lines = log.mock.calls.map((args) => `${args.join(" ")}\n`).join("");
    } finally {
      log.mockRestore();
    }
    const warnings: string[] = [];
    const warn = (message: string) => void warnings.push(message);

    expect(await iosTime(request, warn)).toBe(iosStatusTime(contentTime()));
    expect(await androidClock(request, lines, warn)).toBe(ADB.demoClock(contentTime()).join(" "));
    expect(warnings).toEqual([]);
  });
});
