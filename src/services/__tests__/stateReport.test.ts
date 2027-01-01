import * as Notifications from "expo-notifications";
import { File, Paths } from "expo-file-system";

import { getForegroundPermissionsAsync } from "@/adapters/location";
import { PRAYER_ID } from "@/constants/Prayer";
import { PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { LocationMode } from "@/enums/location";
import { ReaderViewMode } from "@/enums/quran";
import { AppLocale } from "@/enums/app";
import { getDirectory } from "@/services/db";
import { describePhoneState, PHONE_STATE_REPORT_SECTION } from "@/services/stateReport";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import { useQuranStore } from "@/stores/quran";
import { describeAlarmPermissions } from "@/utils/alarmReport";
import { AppLogger } from "@/utils/appLogger";

jest.mock("expo-notifications", () => ({ getPermissionsAsync: jest.fn() }));
// A plain path, as Android gives it.
jest.mock("expo-sqlite", () => ({
  defaultDatabaseDirectory: "/data/user/0/dev.nedaa.android/files/SQLite",
}));
jest.mock("expo-file-system", () => ({
  File: jest.fn(),
  Paths: { availableDiskSpace: 0 },
}));
jest.mock("@/adapters/location", () => ({ getForegroundPermissionsAsync: jest.fn() }));
jest.mock("@/services/db", () => ({ getDirectory: jest.fn() }));
jest.mock("@/utils/alarmReport", () => ({ describeAlarmPermissions: jest.fn() }));
jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log, registerReportSection: jest.fn() } };
});
jest.mock("@/stores/athkar-audio", () => ({ useAthkarAudioStore: { getState: jest.fn() } }));
jest.mock("@/stores/app", () => ({ useAppStore: { getState: jest.fn() } }));
jest.mock("@/stores/location", () => ({ useLocationStore: { getState: jest.fn() } }));
jest.mock("@/stores/prayerTimes", () => ({ usePrayerTimesStore: { getState: jest.fn() } }));
jest.mock("@/stores/providerSettings", () => ({
  useProviderSettingsStore: { getState: jest.fn() },
}));
jest.mock("@/stores/quran", () => ({ useQuranStore: { getState: jest.fn() } }));
jest.mock("@/utils/date", () => ({ deviceTimeZone: () => "Asia/Riyadh" }));

// Registered at import; read before any test can clear the mock.
const registered = jest
  .mocked(AppLogger.registerReportSection)
  .mock.calls.find(([name]) => name === PHONE_STATE_REPORT_SECTION)?.[1];

const MB = 1024 * 1024;
/** What a place or a path must never leave in the section. */
const PLACE_LEAKS = ["makkah", "riyadh", "asia", "4225", "8262", "/var/mobile", "notes.txt"];
const HOSTILE_MESSAGE =
  "failed at /var/mobile/Containers/Data/Application/0A1B/notes.txt for Makkah 21.4225,39.8262";

const hostile = (): Error => new Error(HOSTILE_MESSAGE);

/** A copy of `state` whose `key` throws when read. */
const throwingOn = (state: object, key: string): never =>
  Object.defineProperty({ ...state }, key, {
    get: () => {
      throw hostile();
    },
  }) as never;

/** Database files on the phone, by file name, in bytes. */
const files: Record<string, number> = {
  "nedaa.db": 2 * MB,
  "nedaa.db-wal": 512 * 1024,
  "athkar.db": 300 * 1024,
  ExpoSQLiteStorage: 40 * 1024,
};

const appState = { locale: AppLocale.AR, hijriDaysOffset: -1 };
const locationState = {
  locationMode: LocationMode.MANUAL,
  manualLocation: { city: "Makkah", latitude: 21.4225, longitude: 39.8262 },
  locationDetails: {
    coords: { latitude: 21.4225, longitude: 39.8262 },
    address: { city: "Makkah", country: "Saudi Arabia" },
    timezone: "Asia/Riyadh",
  },
};
const timesState = {
  usingDefaultLocation: false,
  timesCoords: { latitude: 21.4225, longitude: 39.8262 },
  timesSplit: false,
};
const providerState = {
  getCurrentProviderKey: () => "ALADHAN",
  getCurrentSettings: () => ({ method: 4, madhab: 0 }),
};

/** Each read, and how to make it throw with a path and a place. */
const READS: { name: string; fail: () => void }[] = [
  {
    name: "permissions",
    fail: () => jest.mocked(Notifications.getPermissionsAsync).mockRejectedValue(hostile()),
  },
  { name: "alarm", fail: () => jest.mocked(describeAlarmPermissions).mockRejectedValue(hostile()) },
  {
    name: "storage",
    fail: () =>
      Object.defineProperty(Paths, "availableDiskSpace", {
        configurable: true,
        get: () => {
          throw hostile();
        },
      }),
  },
  { name: "databases", fail: () => jest.mocked(getDirectory).mockRejectedValue(hostile()) },
  // The app store feeds two reads; it fails only for the one named.
  {
    name: "language",
    fail: () => jest.mocked(useAppStore.getState).mockReturnValue(throwingOn(appState, "locale")),
  },
  {
    name: "time",
    fail: () =>
      jest
        .mocked(useLocationStore.getState)
        .mockReturnValue(throwingOn(locationState, "locationDetails")),
  },
  {
    name: "hijri",
    fail: () =>
      jest.mocked(useAppStore.getState).mockReturnValue(throwingOn(appState, "hijriDaysOffset")),
  },
  {
    name: "reader",
    fail: () =>
      jest.mocked(useQuranStore.getState).mockImplementation(() => {
        throw hostile();
      }),
  },
  {
    name: "place",
    fail: () =>
      jest
        .mocked(useLocationStore.getState)
        .mockReturnValue(throwingOn(locationState, "locationMode")),
  },
  {
    name: "times",
    fail: () =>
      jest.mocked(usePrayerTimesStore.getState).mockImplementation(() => {
        throw hostile();
      }),
  },
];

beforeEach(() => {
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
  jest.mocked(getForegroundPermissionsAsync).mockResolvedValue({ status: "denied" } as never);
  jest.mocked(describeAlarmPermissions).mockResolvedValue(["Authorization: authorized"]);
  Object.defineProperty(Paths, "availableDiskSpace", {
    configurable: true,
    get: () => 1536 * MB,
  });
  jest.mocked(getDirectory).mockResolvedValue("file:///group");
  jest.mocked(File).mockImplementation((dir: unknown, name: unknown) => {
    // Android's File rejects a path with no scheme.
    if (!String(dir).startsWith("file://")) throw new Error("URI is not absolute");
    return { exists: String(name) in files, size: files[String(name)] } as never;
  });
  jest.mocked(useAppStore.getState).mockReturnValue(appState as never);
  jest.mocked(useLocationStore.getState).mockReturnValue(locationState as never);
  jest.mocked(usePrayerTimesStore.getState).mockReturnValue(timesState as never);
  jest.mocked(useProviderSettingsStore.getState).mockReturnValue(providerState as never);
  jest.mocked(useQuranStore.getState).mockReturnValue({
    readerMode: ReaderViewMode.MADINAH,
  } as never);
});

describe("describePhoneState", () => {
  it("is registered as a section of every full report", () => {
    expect(registered).toBe(describePhoneState);
  });

  it("gives each read on its own line", async () => {
    const lines = (await describePhoneState()).split("\n");

    expect(lines).toEqual([
      "permissions: notifications=granted location=denied",
      "alarm: Authorization: authorized",
      "storage: free=1536MB",
      "databases: times=2048KB(wal 512KB) athkar=300KB(wal none) settings=40KB(wal none)",
      `language: app=${AppLocale.AR}`,
      expect.stringMatching(/^time: utcOffset=[+-]\d{2}:\d{2} placeZoneIsPhoneZone=true$/),
      "hijri: offset=-1",
      `reader: mode=${ReaderViewMode.MADINAH}`,
      `place: mode=${LocationMode.MANUAL}`,
      "times: provider=ALADHAN method=4 madhab=0 latitudeAdjustment=? midnightMode=? " +
        "tuned=false place=verified split=false",
    ]);
  });

  it.each([
    ["a plain path", "/data/user/0/dev.nedaa.android/files/SQLite"],
    ["a file address", "file:///group"],
  ])("gives the database sizes when the directory is %s", async (_kind, directory) => {
    jest.mocked(getDirectory).mockResolvedValue(directory);

    await expect(describePhoneState()).resolves.toContain(
      "databases: times=2048KB(wal 512KB) athkar=300KB(wal none) settings=40KB(wal none)"
    );
  });

  it.each([
    [0, false],
    [-1, true],
    [1, true],
  ])("reports tuned for a Fajr offset of %i as %s", async (offset, tuned) => {
    const tune = { ...PRAYER_TIME_PROVIDERS.ALADHAN.tuning, [PRAYER_ID.FAJR]: offset };
    jest.mocked(useProviderSettingsStore.getState).mockReturnValue({
      ...providerState,
      getCurrentSettings: () => ({ ...providerState.getCurrentSettings(), tune }),
    } as never);

    await expect(describePhoneState()).resolves.toContain(` tuned=${tuned} `);
  });

  it.each(READS)("keeps the other lines when $name fails", async ({ name, fail }) => {
    const whole = (await describePhoneState()).split("\n");
    fail();

    const lines = (await describePhoneState()).split("\n");

    expect(lines).toHaveLength(READS.length);
    lines.forEach((line, i) => {
      if (READS[i].name === name) {
        expect(line).toMatch(new RegExp(`^${name}: read failed Error "`));
      } else {
        expect(line).toBe(whole[i]);
      }
    });
    const text = lines.join("\n").toLowerCase();
    for (const leak of PLACE_LEAKS) expect(text).not.toContain(leak);
  });

  // A chosen place keeps its name, coordinates and zone in the stores.
  it("leaves out the place's name, coordinates and zone", async () => {
    const text = (await describePhoneState()).toLowerCase();

    for (const leak of PLACE_LEAKS) expect(text).not.toContain(leak);
  });

  it("names a place zone that is not the phone's", async () => {
    jest.mocked(useLocationStore.getState).mockReturnValue({
      ...locationState,
      locationDetails: { ...locationState.locationDetails, timezone: "Europe/London" },
    } as never);

    const text = await describePhoneState();

    expect(text).toContain("placeZoneIsPhoneZone=false");
    expect(text.toLowerCase()).not.toContain("london");
  });

  it("writes a fractional value as unknown, so no coordinate passes", async () => {
    jest.mocked(useAppStore.getState).mockReturnValue({
      ...appState,
      hijriDaysOffset: 21.4225,
    } as never);

    await expect(describePhoneState()).resolves.toContain("hijri: offset=?");
  });
});
