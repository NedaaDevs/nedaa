import { APP_SCHEME } from "@/constants/App";
import { SCREENSHOT_PLACE, SCREENSHOT_STAGE } from "@/constants/Screenshot";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { ASR_SCHOOL, PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { router as expoRouter } from "expo-router";
import { SCREENSHOT_NOW_MS, pinScreenshotMoment } from "@/screenshot-mode/clock";
import { announceScreenshotReady } from "@/screenshot-mode/announceScreenshotReady";
import { SCREENSHOT_PLACES } from "@/screenshot-mode/places";
import { installScreenshotRouter } from "@/screenshot-mode/router";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useScreenshotStore } from "@/stores/screenshotStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import type {
  AladhanApiParams,
  AladhanMethodNameKey,
  AladhanSettings,
} from "@/types/providers/aladhan";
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
jest.mock("@/screenshot-mode/announceScreenshotReady", () => ({
  announceScreenshotReady: jest.fn(),
}));
jest.mock("@/utils/alarmReport", () => ({
  alarmLog: { i: jest.fn(), w: jest.fn(), e: jest.fn() },
}));

const ALADHAN = PRAYER_TIME_PROVIDERS.ALADHAN.id;
const MAKKAH_DAY_URL = `${APP_SCHEME}://screenshot/prayer-times?locale=en&seed=makkah-dhuhr-1h33m&scenario=makkah-day&shot=t1`;

const methodNamed = (key: AladhanMethodNameKey) =>
  PRAYER_TIME_PROVIDERS.ALADHAN.methods.find((method) => method.nameKey === key)?.id;

// A day in Makkah's zone; its Asr shows which school fetched it.
const makkahDay = (asr: string): DayPrayerTimes => ({
  date: 20270422,
  timezone: "Asia/Riyadh",
  timings: {
    [PRAYER_ID.FAJR]: "2027-04-22T01:30:00.000Z",
    [PRAYER_ID.DHUHR]: "2027-04-22T09:19:00.000Z",
    [PRAYER_ID.ASR]: asr,
    [PRAYER_ID.MAGHRIB]: "2027-04-22T15:42:00.000Z",
    [PRAYER_ID.ISHA]: "2027-04-22T17:12:00.000Z",
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: "2027-04-22T02:56:00.000Z",
  } as DayPrayerTimes["otherTimings"],
});

// Stored before the shot, under Hanafi Asr; the shot's fetch is Shafi'i.
const STALE = makkahDay("2027-04-22T13:20:00.000Z");
const FRESH = makkahDay("2027-04-22T12:40:00.000Z");

let asked: AladhanApiParams | null = null;
// What the fetch applied when it was not the asked method.
let appliedInstead: AladhanSettings | undefined;
// The day a forced load fetches.
let fetched = FRESH;
// A forced load fetches anew; an unforced one keeps the stored rows.
const load = jest.fn(async (force?: boolean) => {
  if (force) {
    asked = transformAladhanParams();
    usePrayerTimesStore.setState({ todayTimings: fetched });
    // The API's echo of what it applied, as the app's fetch records it.
    const applied = useProviderSettingsStore.getState().getCurrentSettings();
    useProviderSettingsStore.setState({ inEffect: appliedInstead ?? applied ?? null });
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
  appliedInstead = undefined;
  fetched = FRESH;
  load.mockClear();
  jest.mocked(expoRouter.replace).mockClear();
  jest.mocked(announceScreenshotReady).mockClear();
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: STALE,
    tomorrowTimings: null,
    loadPrayerTimesAtCurrentPlace: load,
  });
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
    await open(MAKKAH_DAY_URL);

    const { method, school } = SCREENSHOT_PLACES[SCREENSHOT_PLACE.MAKKAH].calc;
    expect(useProviderSettingsStore.getState().getCurrentSettings()).toMatchObject({
      method,
      madhab: school,
    });
  });

  it("is the one the times are fetched with", async () => {
    await open(MAKKAH_DAY_URL);

    const { method, school } = SCREENSHOT_PLACES[SCREENSHOT_PLACE.MAKKAH].calc;
    expect(asked?.options).toMatchObject({ method, school });
  });

  it("leaves no stored row fetched under another method standing", async () => {
    await open(MAKKAH_DAY_URL);

    expect(load).toHaveBeenCalledWith(true);
    expect(usePrayerTimesStore.getState().todayTimings).toBe(FRESH);
    expect(expoRouter.replace).toHaveBeenCalled();
  });

  it("is never written outside screenshot mode", async () => {
    mockScreenshotMode = false;
    await open(MAKKAH_DAY_URL);

    expect(useProviderSettingsStore.getState().getCurrentSettings()).toEqual({
      method: methodNamed("isna"),
      madhab: ASR_SCHOOL.HANAFI,
    });
    expect(load).not.toHaveBeenCalled();
  });
});

// The API can apply another method or school than the one asked for.
describe("a shot's times under another method", () => {
  it.each([
    ["another method", { method: methodNamed("karachi"), madhab: ASR_SCHOOL.SHAFI }],
    ["another school", { method: methodNamed("makkah"), madhab: ASR_SCHOOL.HANAFI }],
  ])("fails the shot when the fetch applied %s", async (_, applied) => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    appliedInstead = applied;
    await open(MAKKAH_DAY_URL);

    expect(expoRouter.replace).not.toHaveBeenCalled();
    expect(announceScreenshotReady).toHaveBeenCalledWith(
      expect.objectContaining({ token: "t1", stage: SCREENSHOT_STAGE.STEPS_FAILED })
    );
    error.mockRestore();
  });

  it.each([
    ["the fetch fails", () => Promise.resolve(false)],
    ["the fetch rejects", () => Promise.reject(new Error("offline"))],
  ])("fails the shot at once when %s", async (_, fetch) => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    load.mockImplementationOnce(fetch);
    await open(MAKKAH_DAY_URL);

    expect(expoRouter.replace).not.toHaveBeenCalled();
    expect(announceScreenshotReady).toHaveBeenCalledWith(
      expect.objectContaining({
        token: "t1",
        stage: SCREENSHOT_STAGE.STEPS_FAILED,
        error: expect.stringContaining("no prayer times for makkah"),
      })
    );
    error.mockRestore();
  });

  it("fails the shot when no fetch says what it applied", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    load.mockImplementationOnce(async () => {
      usePrayerTimesStore.setState({ todayTimings: FRESH });
      useProviderSettingsStore.setState({ inEffect: null });
      return true;
    });
    await open(MAKKAH_DAY_URL);

    expect(expoRouter.replace).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

// A load begun before the shot fetches under the method it found then.
describe("a shot's method change", () => {
  it("supersedes loads already running, as a move does", async () => {
    await open(MAKKAH_DAY_URL);
    const before = useLocationStore.getState().placeRevision;
    // Another method restored after the first shot, the place unchanged.
    useProviderSettingsStore.setState({
      allSettings: { [ALADHAN]: { method: methodNamed("isna"), madhab: ASR_SCHOOL.SHAFI } },
    });
    await open(MAKKAH_DAY_URL.replace("shot=t1", "shot=t2"));

    expect(useLocationStore.getState().placeRevision).toBe(before + 1);
  });

  it("leaves running loads alone when the method already holds", async () => {
    await open(MAKKAH_DAY_URL);
    const before = useLocationStore.getState().placeRevision;
    await open(MAKKAH_DAY_URL.replace("shot=t1", "shot=t2"));

    expect(useLocationStore.getState().placeRevision).toBe(before);
  });

  it("fails the shot when another method lands before it settles", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    load.mockImplementationOnce(async () => {
      usePrayerTimesStore.setState({ todayTimings: FRESH });
      const asked = useProviderSettingsStore.getState().getCurrentSettings();
      useProviderSettingsStore.setState({ inEffect: asked ?? null });
      // A load begun earlier stores its own fetch after this one.
      setTimeout(() => {
        useProviderSettingsStore.setState({
          inEffect: { method: methodNamed("karachi"), madhab: ASR_SCHOOL.SHAFI },
        });
      }, 50);
      return true;
    });
    await open(MAKKAH_DAY_URL);

    expect(useScreenshotStore.getState().screen).toBeNull();
    expect(announceScreenshotReady).toHaveBeenCalledWith(
      expect.objectContaining({ token: "t1", stage: SCREENSHOT_STAGE.STEPS_FAILED })
    );
    error.mockRestore();
  });
});

// Makkah's day scenario stands at 11:30 UTC and promises Asr next.
describe("a scenario's promised next prayer", () => {
  it("opens the shot when Today names it next", async () => {
    await open(MAKKAH_DAY_URL);

    expect(expoRouter.replace).toHaveBeenCalled();
    expect(announceScreenshotReady).not.toHaveBeenCalled();
  });

  it("fails the shot when another prayer is next", async () => {
    // Asr came in an hour before, so Maghrib is next.
    fetched = makkahDay("2027-04-22T10:30:00.000Z");
    await open(MAKKAH_DAY_URL);

    expect(expoRouter.replace).not.toHaveBeenCalled();
    expect(announceScreenshotReady).toHaveBeenCalledWith(
      expect.objectContaining({ token: "t1", stage: SCREENSHOT_STAGE.STEPS_FAILED })
    );
  });

  it("fails the shot when Today names it as just come in", async () => {
    // Asr came in a minute before, so Today names it the current prayer.
    fetched = makkahDay("2027-04-22T11:29:00.000Z");
    await open(MAKKAH_DAY_URL);

    expect(expoRouter.replace).not.toHaveBeenCalled();
    expect(announceScreenshotReady).toHaveBeenCalledWith(
      expect.objectContaining({ token: "t1", stage: SCREENSHOT_STAGE.STEPS_FAILED })
    );
  });
});
