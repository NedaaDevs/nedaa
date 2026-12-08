import {
  FIRST_VERSION_KEY,
  FIRST_VERSION_ORIGIN,
  PRE_RECORD_MAJOR,
  PRIOR_STATE_KEY,
} from "@/constants/FirstVersion";

// One in-memory kv-store behind the stores, the session counter and the record.
const mockSaved = new Map<string, string>();
let mockVersion = "2.10.14";

jest.mock("expo-sqlite/kv-store", () => {
  const write = (key: string, value: string) => {
    mockSaved.set(key, value);
  };
  return {
    __esModule: true,
    default: {
      getItem: (key: string) => Promise.resolve(mockSaved.get(key) ?? null),
      getItemAsync: (key: string) => Promise.resolve(mockSaved.get(key) ?? null),
      getItemSync: (key: string) => mockSaved.get(key) ?? null,
      setItem: (key: string, value: string) => Promise.resolve(write(key, value)),
      setItemAsync: (key: string, value: string) => Promise.resolve(write(key, value)),
      setItemSync: write,
      removeItem: (key: string) => Promise.resolve(void mockSaved.delete(key)),
    },
  };
});

jest.mock("expo-application", () => ({
  get nativeApplicationVersion() {
    return mockVersion;
  },
  getInstallationTimeAsync: () => Promise.resolve(Date.UTC(2024, 4, 6)),
}));

jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log, registerReportSection: jest.fn() } };
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Loaded after the mocks exist: importing a store starts its hydration.
/* eslint-disable @typescript-eslint/no-require-imports */
const { recordFirstVersion } =
  require("@/services/firstVersion") as typeof import("@/services/firstVersion");
const { useAppStore } = require("@/stores/app") as typeof import("@/stores/app");
const { useLocationStore } = require("@/stores/location") as typeof import("@/stores/location");
const { trackAppSession } =
  require("@/utils/reviewPrompt") as typeof import("@/utils/reviewPrompt");
/* eslint-enable @typescript-eslint/no-require-imports */

/** The first launch of a recording build, after the given code ran on 2.x. */
const firstRecordingLaunch = async () => {
  mockVersion = "3.0.0";
  await recordFirstVersion();
  return JSON.parse(mockSaved.get(FIRST_VERSION_KEY) ?? "null");
};

beforeEach(async () => {
  // Importing the stores starts their hydration, which writes too.
  await settle();
  mockSaved.clear();
  mockVersion = "2.10.14";
});

describe("first-version record over state the real code writes", () => {
  it("reads every key the stores and the session counter write", async () => {
    await trackAppSession();
    useAppStore.getState().setIsFirstRun(false);
    useLocationStore.getState().clearManualLocation();
    await settle();

    for (const key of Object.values(PRIOR_STATE_KEY)) {
      expect(mockSaved.get(key)).toEqual(expect.any(String));
    }
  });

  it("classifies the session counter's state as an upgrade from that version", async () => {
    await trackAppSession();

    expect((await firstRecordingLaunch()).start).toMatchObject({
      origin: FIRST_VERSION_ORIGIN.UPGRADE,
      major: 2,
      lastPriorVersion: "2.10.14",
      setupCompleted: false,
    });
  });

  it("classifies the location store's state as an upgrade", async () => {
    useLocationStore.getState().clearManualLocation();
    await settle();

    expect((await firstRecordingLaunch()).start).toMatchObject({
      origin: FIRST_VERSION_ORIGIN.UPGRADE,
      major: PRE_RECORD_MAJOR,
    });
  });

  it("classifies this build's app store state as a recording build that already ran", async () => {
    useAppStore.getState().setIsFirstRun(false);
    await settle();

    expect((await firstRecordingLaunch()).start.origin).toBe(FIRST_VERSION_ORIGIN.UNKNOWN);
  });
});
