import { APP_SCHEME } from "@/constants/App";
import { recordApplied } from "@/screenshot-mode/__tests__/fixtures/recordApplied";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { SCREENSHOT_PLACE, SCREENSHOT_STAGE } from "@/constants/Screenshot";
import { TODAY_STYLE } from "@/constants/Today";
import { ASR_SCHOOL, PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { AppLocale, AppMode } from "@/enums/app";
import {
  SAVED_SETTINGS_WAIT_MS,
  SETTLE_MS,
  installScreenshotRouter,
} from "@/screenshot-mode/router";
import { announceScreenshotReady } from "@/screenshot-mode/announceScreenshotReady";
import { SCREENSHOT_PLACES, placeOfPreset } from "@/screenshot-mode/places";
import { getPreset } from "@/screenshot-mode/presets";
import { useAppStore } from "@/stores/app";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { usePreferencesStore } from "@/stores/preferences";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useQuranStore } from "@/stores/quran";
import { useScreenshotStore } from "@/stores/screenshotStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";

const shotUrl = (token: string) =>
  `${APP_SCHEME}://screenshot/qibla?locale=ar&theme=dark&seed=istanbul-pointing-141&shot=${token}`;
const SHOT_URL = shotUrl("t-1");

let mockLaunched: string | null = SHOT_URL;
let mockOnUrl: ((event: { url: string }) => void) | undefined;

// Each store's read, held until a test finishes it. The map lives in the mock:
// the stores' first read runs while the imports load, before this file's own.
jest.mock("expo-sqlite/kv-store", () => {
  const heldReads = new Map();
  const storage = {
    getItem: jest.fn(
      (key: string) =>
        new Promise((resolve) => {
          heldReads.set(key, (state: object) => resolve(JSON.stringify({ state, version: 0 })));
        })
    ),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
    getItemSync: jest.fn(() => null),
    setItemSync: jest.fn(),
    removeItemSync: jest.fn(),
  };
  return {
    __esModule: true,
    default: storage,
    SQLiteStorage: jest.fn(() => storage),
    heldReads,
  };
});
// The real logger starts a flush interval that would keep jest running.
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    flushAll: jest.fn(),
    create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }),
    registerReportSection: jest.fn(),
  },
}));
jest.mock("@/screenshot-mode/announceScreenshotReady", () => ({
  announceScreenshotReady: jest.fn(),
}));
jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));
jest.mock("@/screenshot-mode/launchShotUrl", () => ({ launchShotUrl: () => mockLaunched }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("expo-linking", () => ({
  getInitialURL: jest.fn(() => Promise.resolve(null)),
  addEventListener: (_: string, onUrl: (event: { url: string }) => void) => {
    mockOnUrl = onUrl;
    return { remove: jest.fn() };
  },
}));

const { heldReads: mockHeldReads } = jest.requireMock<{
  heldReads: Map<string, (state: object) => void>;
}>("expo-sqlite/kv-store");

const storageKey = (store: { persist: { getOptions: () => { name?: string } } }) => {
  const { name } = store.persist.getOptions();
  if (name === undefined) throw new Error("a persisted store has no storage key");
  return name;
};

const APP_KEY = storageKey(useAppStore);
const QURAN_KEY = storageKey(useQuranStore);
const PREFERENCES_KEY = storageKey(usePreferencesStore);
const PRAYER_TIMES_KEY = storageKey(usePrayerTimesStore);
const PROVIDER_KEY = storageKey(useProviderSettingsStore);
const ALL_KEYS = [APP_KEY, QURAN_KEY, PREFERENCES_KEY, PRAYER_TIMES_KEY, PROVIDER_KEY];

// Every store the router waits for, each loading its saved state.
const DISK_STORES = [
  useAppStore,
  useQuranStore,
  usePreferencesStore,
  usePrayerTimesStore,
  useProviderSettingsStore,
] as const;

const ALADHAN = PRAYER_TIME_PROVIDERS.ALADHAN.id;
const SHOT_PLACE = SCREENSHOT_PLACES[placeOfPreset(getPreset("qibla", "istanbul-pointing-141"))];
// The method the shot before saved: Makkah's, never Istanbul's.
const SAVED_METHOD = SCREENSHOT_PLACES[SCREENSHOT_PLACE.MAKKAH].calc.method;

// A day the shot never asks for, so a saved one that comes back shows.
const SAVED_DAY = 20250101;

// The shot's day where its preset is set, on the pinned 13 May 2026.
const SHOT_DAY: DayPrayerTimes = {
  date: 20260513,
  timezone: SCREENSHOT_PLACES[placeOfPreset(getPreset("qibla", "istanbul-pointing-141"))].timezone,
  timings: {
    [PRAYER_ID.FAJR]: "2026-05-13T01:20:00.000Z",
    [PRAYER_ID.DHUHR]: "2026-05-13T09:20:00.000Z",
    [PRAYER_ID.ASR]: "2026-05-13T12:40:00.000Z",
    [PRAYER_ID.MAGHRIB]: "2026-05-13T15:50:00.000Z",
    [PRAYER_ID.ISHA]: "2026-05-13T17:20:00.000Z",
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: "2026-05-13T02:40:00.000Z",
    [OTHER_TIMING.SUNSET]: "2026-05-13T15:50:00.000Z",
  } as DayPrayerTimes["otherTimings"],
};

// Fetches the shot's day, as the app's own fetch would.
const loadDay = jest.fn(async () => {
  usePrayerTimesStore.setState({ todayTimings: SHOT_DAY });
  recordApplied();
  return true;
});

// The device saved English, light, its own reader paper, the simple Today and
// an old day's times.
const SAVED: Record<string, object> = {
  [APP_KEY]: { locale: AppLocale.EN, mode: AppMode.LIGHT },
  [QURAN_KEY]: { quranThemeOverride: true },
  [PREFERENCES_KEY]: { todayStyle: TODAY_STYLE.SIMPLE },
  [PRAYER_TIMES_KEY]: { todayTimings: { date: SAVED_DAY } },
  [PROVIDER_KEY]: {
    currentProviderId: ALADHAN,
    allSettings: { [ALADHAN]: { method: SAVED_METHOD, madhab: ASR_SCHOOL.HANAFI } },
  },
};

const finishRead = async (key: string) => {
  mockHeldReads.get(key)?.(SAVED[key]);
  await jest.advanceTimersByTimeAsync(0);
};

const finishReads = async (keys: readonly string[]) => {
  for (const key of keys) await finishRead(key);
};

const expectTheShot = () => {
  expect(useAppStore.getState().locale).toBe(AppLocale.AR);
  expect(useAppStore.getState().mode).toBe(AppMode.DARK);
  expect(useQuranStore.getState().quranThemeOverride).toBe(false);
  expect(usePreferencesStore.getState().todayStyle).toBe(TODAY_STYLE.BOWL);
  expect(usePrayerTimesStore.getState().todayTimings?.date).toBe(SHOT_DAY.date);
  expect(useScreenshotStore.getState().screen).toBe("qibla");
  expect(useProviderSettingsStore.getState().getCurrentSettings()).toMatchObject({
    method: SHOT_PLACE.calc.method,
    madhab: SHOT_PLACE.calc.school,
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  mockHeldReads.clear();
  mockLaunched = SHOT_URL;
  loadDay.mockClear();
  jest.mocked(announceScreenshotReady).mockClear();
  usePrayerTimesStore.setState({ todayTimings: null, loadPrayerTimesAtCurrentPlace: loadDay });
  // A cold launch, every saved state still loading; setLocale skips the
  // widget refresh, an import() jest cannot run.
  useAppStore.setState({
    hasHydrated: false,
    setLocale: (locale) => useAppStore.setState({ locale }),
  });
  for (const store of DISK_STORES) {
    void store.persist.rehydrate();
  }
});
afterEach(() => {
  jest.useRealTimers();
  useScreenshotStore.getState().reset();
});

describe("installScreenshotRouter and the saved settings", () => {
  it("keeps the launch shot's settings when the saved ones load after it", async () => {
    installScreenshotRouter();
    await jest.advanceTimersByTimeAsync(0);
    await finishReads(ALL_KEYS);
    await jest.advanceTimersByTimeAsync(SETTLE_MS);

    expectTheShot();
  });

  it("keeps the shot of a link that arrives before the saved ones load", async () => {
    mockLaunched = null;
    installScreenshotRouter();
    mockOnUrl?.({ url: SHOT_URL });
    await jest.advanceTimersByTimeAsync(0);
    await finishReads(ALL_KEYS);
    await jest.advanceTimersByTimeAsync(SETTLE_MS);

    expectTheShot();
  });

  it("applies the shot at once when the saved ones loaded first", async () => {
    await finishReads(ALL_KEYS);
    expect(useAppStore.getState()).toMatchObject({ hasHydrated: true, mode: AppMode.LIGHT });
    expect(usePreferencesStore.getState().todayStyle).toBe(TODAY_STYLE.SIMPLE);

    installScreenshotRouter();
    await jest.advanceTimersByTimeAsync(SETTLE_MS);

    expectTheShot();
  });

  // A cold launch never trusts a saved day: it may be another city's.
  it("opens a later shot on the day already loaded, with no fetch", async () => {
    await finishReads(ALL_KEYS);
    installScreenshotRouter();
    await jest.advanceTimersByTimeAsync(SETTLE_MS);
    expect(loadDay).toHaveBeenCalledTimes(1);

    mockOnUrl?.({ url: shotUrl("t-2") });
    await jest.advanceTimersByTimeAsync(SETTLE_MS);

    expect(loadDay).toHaveBeenCalledTimes(1);
    expect(useScreenshotStore.getState().token).toBe("t-2");
    expectTheShot();
  });

  it.each([QURAN_KEY, PREFERENCES_KEY, PRAYER_TIMES_KEY, PROVIDER_KEY])(
    "waits for %s when it loads last",
    async (lateKey) => {
      installScreenshotRouter();
      await finishReads(ALL_KEYS.filter((key) => key !== lateKey));
      await jest.advanceTimersByTimeAsync(SETTLE_MS);
      expect(useScreenshotStore.getState().screen).toBeNull();

      await finishRead(lateKey);
      await jest.advanceTimersByTimeAsync(SETTLE_MS);

      expectTheShot();
    }
  );

  // A failed read never finishes a store's load, and a slow one would
  // overwrite the shot once it opened; either way the capture fails.
  it("fails the shot, unopened, when a store is still loading after the wait", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    installScreenshotRouter();
    await finishReads(ALL_KEYS.filter((key) => key !== QURAN_KEY));
    await jest.advanceTimersByTimeAsync(SAVED_SETTINGS_WAIT_MS + SETTLE_MS);

    expect(announceScreenshotReady).toHaveBeenCalledWith(
      expect.objectContaining({
        token: "t-1",
        stage: SCREENSHOT_STAGE.STEPS_FAILED,
        error: expect.stringContaining(QURAN_KEY),
      })
    );
    expect(useScreenshotStore.getState().screen).toBeNull();

    await finishRead(QURAN_KEY);
    await jest.advanceTimersByTimeAsync(SETTLE_MS);

    expect(useScreenshotStore.getState().screen).toBeNull();
    expect(useAppStore.getState().locale).toBe(AppLocale.EN);
    error.mockRestore();
  });

  it("opens a later link once the late store has loaded", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    installScreenshotRouter();
    await finishReads(ALL_KEYS.filter((key) => key !== QURAN_KEY));
    await jest.advanceTimersByTimeAsync(SAVED_SETTINGS_WAIT_MS);
    await finishRead(QURAN_KEY);

    mockOnUrl?.({ url: shotUrl("t-2") });
    await jest.advanceTimersByTimeAsync(SETTLE_MS);

    expect(useScreenshotStore.getState().token).toBe("t-2");
    expectTheShot();
    error.mockRestore();
  });

  it("fails nothing when every store loads in time", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    installScreenshotRouter();
    await finishReads(ALL_KEYS);
    await jest.advanceTimersByTimeAsync(SAVED_SETTINGS_WAIT_MS + SETTLE_MS);

    expect(announceScreenshotReady).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
