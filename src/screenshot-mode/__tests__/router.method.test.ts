import { SCREENSHOT_PLACE } from "@/constants/Screenshot";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { ASR_SCHOOL, PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { router as expoRouter } from "expo-router";
import { SCREENSHOT_NOW_MS, pinScreenshotMoment } from "@/screenshot-mode/clock";
import { SCREENSHOT_PLACES } from "@/screenshot-mode/places";
import { installScreenshotRouter } from "@/screenshot-mode/router";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useScreenshotStore } from "@/stores/screenshotStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import type { AladhanApiParams } from "@/types/providers/aladhan";
import { transformAladhanParams } from "@/utils/providers/aladhan";

let mockUrl = "";
let mockScreenshotMode = true;

jest.mock("@/screenshot-mode/flag", () => ({
  get IS_SCREENSHOT_MODE() {
    return mockScreenshotMode;
  },
}));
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

const ALADHAN = PRAYER_TIME_PROVIDERS.ALADHAN.id;
const KARACHI_DAY_URL =
  "nedaa://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-2h14m&scenario=karachi-day";

const methodNamed = (key: string) =>
  PRAYER_TIME_PROVIDERS.ALADHAN.methods.find((method) => method.nameKey === key)?.id;

// A day in Karachi's zone; its Asr shows which school fetched it.
const karachiDay = (asr: string): DayPrayerTimes => ({
  date: 20270422,
  timezone: "Asia/Karachi",
  timings: {
    [PRAYER_ID.FAJR]: "2027-04-21T23:30:00.000Z",
    [PRAYER_ID.DHUHR]: "2027-04-22T07:31:00.000Z",
    [PRAYER_ID.ASR]: asr,
    [PRAYER_ID.MAGHRIB]: "2027-04-22T13:57:00.000Z",
    [PRAYER_ID.ISHA]: "2027-04-22T15:17:00.000Z",
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: "2027-04-22T00:50:00.000Z",
  } as DayPrayerTimes["otherTimings"],
});

// Stored before the shot, under Hanafi Asr; the shot's fetch is Shafi'i.
const STALE = karachiDay("2027-04-22T12:05:00.000Z");
const FRESH = karachiDay("2027-04-22T10:59:00.000Z");

let asked: AladhanApiParams | null = null;
// A forced load fetches anew; an unforced one keeps the stored rows.
const load = jest.fn(async (force?: boolean) => {
  if (force) {
    asked = transformAladhanParams();
    usePrayerTimesStore.setState({ todayTimings: FRESH });
  }
  return true;
});

const open = async (url: string) => {
  mockUrl = url;
  installScreenshotRouter();
  await jest.advanceTimersByTimeAsync(1000);
};

beforeEach(() => {
  jest.useFakeTimers();
  asked = null;
  load.mockClear();
  usePrayerTimesStore.setState({ todayTimings: STALE, loadPrayerTimesAtCurrentPlace: load });
  // The device's own choice, which a shot must not keep.
  useProviderSettingsStore.setState({
    currentProviderId: ALADHAN,
    allSettings: { [ALADHAN]: { method: methodNamed("isna"), madhab: ASR_SCHOOL.HANAFI } },
  });
});
afterEach(() => {
  jest.useRealTimers();
  mockScreenshotMode = true;
  pinScreenshotMoment(SCREENSHOT_NOW_MS);
  useScreenshotStore.getState().reset();
});

describe("a shot's calculation method", () => {
  it("is the place's own, written to the applied settings", async () => {
    await open(KARACHI_DAY_URL);

    const { method, school } = SCREENSHOT_PLACES[SCREENSHOT_PLACE.KARACHI].calc;
    expect(useProviderSettingsStore.getState().getCurrentSettings()).toMatchObject({
      method,
      madhab: school,
    });
  });

  it("is the one the times are fetched with", async () => {
    await open(KARACHI_DAY_URL);

    const { method, school } = SCREENSHOT_PLACES[SCREENSHOT_PLACE.KARACHI].calc;
    expect(asked?.options).toMatchObject({ method, school });
  });

  it("leaves no stored row fetched under another method standing", async () => {
    await open(KARACHI_DAY_URL);

    expect(load).toHaveBeenCalledWith(true);
    expect(usePrayerTimesStore.getState().todayTimings).toBe(FRESH);
    expect(expoRouter.replace).toHaveBeenCalled();
  });

  it("is never written outside screenshot mode", async () => {
    mockScreenshotMode = false;
    await open(KARACHI_DAY_URL);

    expect(useProviderSettingsStore.getState().getCurrentSettings()).toEqual({
      method: methodNamed("isna"),
      madhab: ASR_SCHOOL.HANAFI,
    });
    expect(load).not.toHaveBeenCalled();
  });
});
