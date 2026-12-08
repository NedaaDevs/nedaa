import {
  ESTIMATE_SOURCE,
  FIRST_RUN_FIELD,
  FIRST_VERSION_KEY,
  FIRST_VERSION_ORIGIN,
  FIRST_VERSION_REPORT_SECTION,
  FIRST_VERSION_SCHEMA,
  PERSIST_STATE_FIELD,
  PRIOR_STATE_KEY,
  UPGRADE_PATH_FIELD,
} from "@/constants/FirstVersion";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";

let mockVersion: string | null = "3.0.0";
let mockStore: Record<string, string> = {};
let mockInstallTime: () => Promise<number> = () => Promise.resolve(0);
const mockSetItemSync = jest.fn((key: string, value: string) => {
  mockStore[key] = value;
});
const mockGetItemSync = jest.fn((key: string): string | null => mockStore[key] ?? null);
const mockLog = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItemSync: (key: string) => mockGetItemSync(key),
    setItemSync: (key: string, value: string) => mockSetItemSync(key, value),
  },
}));

jest.mock("expo-application", () => ({
  get nativeApplicationVersion() {
    return mockVersion;
  },
  getInstallationTimeAsync: () => mockInstallTime(),
}));

// The service creates its logger at import, before `mockLog` is initialised.
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({
      d: (...args: unknown[]) => mockLog.d(...args),
      i: (...args: unknown[]) => mockLog.i(...args),
      w: (...args: unknown[]) => mockLog.w(...args),
      e: (...args: unknown[]) => mockLog.e(...args),
    }),
    registerReportSection: jest.fn(),
  },
}));

// eslint-disable-next-line import/first -- imports follow the hoisted mocks
import { getStartDates, getStartMajor, recordFirstVersion } from "@/services/firstVersion";
// eslint-disable-next-line import/first
import { AppLogger } from "@/utils/appLogger";

// Registered at import; read before any beforeEach clears the mock.
const reportSection = jest
  .mocked(AppLogger.registerReportSection)
  .mock.calls.find(([name]) => name === FIRST_VERSION_REPORT_SECTION)?.[1];

const INSTALLED = new Date("2024-05-06T07:00:00.000Z");

const stored = () => JSON.parse(mockStore[FIRST_VERSION_KEY] ?? "null");

const seedUpgrader = () => {
  mockStore[PRIOR_STATE_KEY.APP] = JSON.stringify({
    [PERSIST_STATE_FIELD]: { [FIRST_RUN_FIELD]: false },
    version: 0,
  });
  mockStore[PRIOR_STATE_KEY.SESSION_VERSION] = "2.10.14";
};

beforeEach(() => {
  mockVersion = "3.0.0";
  mockStore = {};
  mockInstallTime = () => Promise.resolve(INSTALLED.getTime());
  jest.clearAllMocks();
});

describe("recordFirstVersion", () => {
  it("stores a new install on a device with no earlier state", async () => {
    await recordFirstVersion();

    expect(stored().start).toEqual({
      origin: FIRST_VERSION_ORIGIN.NEW_INSTALL,
      major: 3,
      version: "3.0.0",
    });
  });

  it("classifies from the state read before its first await", async () => {
    seedUpgrader();
    // Startup code that runs during the await stores this build's version.
    mockInstallTime = () => {
      mockStore[PRIOR_STATE_KEY.SESSION_VERSION] = "3.0.0";
      return Promise.resolve(INSTALLED.getTime());
    };

    await recordFirstVersion();

    expect(stored().start).toMatchObject({
      origin: FIRST_VERSION_ORIGIN.UPGRADE,
      lastPriorVersion: "2.10.14",
      estimatedStart: {
        estimatedAt: INSTALLED.toISOString(),
        source: ESTIMATE_SOURCE.INSTALL_TIME,
      },
    });
  });

  it("stores the start before any await, so a process death there keeps the 2.x origin", async () => {
    seedUpgrader();
    // This launch dies during the await, after startup stored 3.x state.
    mockInstallTime = () => {
      mockStore[PRIOR_STATE_KEY.SESSION_VERSION] = "3.0.0";
      mockStore[PRIOR_STATE_KEY.APP] = JSON.stringify({
        [PERSIST_STATE_FIELD]: {
          [FIRST_RUN_FIELD]: false,
          [UPGRADE_PATH_FIELD]: UPGRADE_PATH_STATE.DONE,
        },
        version: 0,
      });
      return new Promise<number>(() => {});
    };
    void recordFirstVersion();
    await Promise.resolve();

    expect(stored().start).toMatchObject({
      origin: FIRST_VERSION_ORIGIN.UPGRADE,
      lastPriorVersion: "2.10.14",
      estimatedStart: null,
    });

    // The next launch sees the 3.x state, keeps the start and fills the estimate.
    mockInstallTime = () => Promise.resolve(INSTALLED.getTime());
    await recordFirstVersion();

    expect(stored().start).toMatchObject({
      origin: FIRST_VERSION_ORIGIN.UPGRADE,
      lastPriorVersion: "2.10.14",
      estimatedStart: {
        estimatedAt: INSTALLED.toISOString(),
        source: ESTIMATE_SOURCE.INSTALL_TIME,
      },
    });
  });

  it("does not replace a record another context wrote after the first read", async () => {
    const other = JSON.stringify({
      schema: FIRST_VERSION_SCHEMA,
      start: { origin: FIRST_VERSION_ORIGIN.UNKNOWN },
      recordedAt: INSTALLED.toISOString(),
      majors: [{ major: 3, version: "3.0.0", firstSeenAt: INSTALLED.toISOString() }],
    });
    mockGetItemSync.mockImplementationOnce((key: string) => {
      const value = mockStore[key] ?? null;
      mockStore[FIRST_VERSION_KEY] = other;
      return value;
    });

    await recordFirstVersion();

    expect(mockStore[FIRST_VERSION_KEY]).toBe(other);
  });

  it("fills the estimate on the record as stored after the await", async () => {
    seedUpgrader();
    const other = JSON.stringify({
      schema: FIRST_VERSION_SCHEMA,
      start: { origin: FIRST_VERSION_ORIGIN.NEW_INSTALL, major: 3, version: "3.0.0" },
      recordedAt: INSTALLED.toISOString(),
      majors: [{ major: 3, version: "3.0.0", firstSeenAt: INSTALLED.toISOString() }],
    });
    mockInstallTime = () => {
      mockStore[FIRST_VERSION_KEY] = other;
      return Promise.resolve(INSTALLED.getTime());
    };

    await recordFirstVersion();

    expect(mockStore[FIRST_VERSION_KEY]).toBe(other);
  });

  it("stores the upgrade without an estimate when the install time is unavailable", async () => {
    seedUpgrader();
    mockInstallTime = () => Promise.reject(new Error("no install time"));

    await recordFirstVersion();

    expect(stored().start).toMatchObject({
      origin: FIRST_VERSION_ORIGIN.UPGRADE,
      estimatedStart: null,
    });
  });

  it("writes nothing on a second launch of the same major", async () => {
    await recordFirstVersion();
    mockSetItemSync.mockClear();

    await recordFirstVersion();

    expect(mockSetItemSync).not.toHaveBeenCalled();
  });

  it("logs a failed write without throwing, and writes on the next launch", async () => {
    mockSetItemSync.mockImplementationOnce(() => {
      throw new Error("disk full");
    });

    await expect(recordFirstVersion()).resolves.toBeUndefined();
    expect(mockLog.e).toHaveBeenCalledTimes(1);
    expect(mockStore[FIRST_VERSION_KEY]).toBeUndefined();

    await recordFirstVersion();
    expect(stored().start.origin).toBe(FIRST_VERSION_ORIGIN.NEW_INSTALL);
  });

  it("logs a failed estimate fill apart, with the start already stored", async () => {
    seedUpgrader();
    mockInstallTime = () => {
      mockGetItemSync.mockImplementationOnce(() => {
        throw new Error("read failed");
      });
      return Promise.resolve(INSTALLED.getTime());
    };

    await expect(recordFirstVersion()).resolves.toBeUndefined();

    expect(mockLog.e).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining("estimated start"),
      expect.any(Error)
    );
    expect(stored().start).toMatchObject({ origin: FIRST_VERSION_ORIGIN.UPGRADE });
  });

  it("writes nothing when the platform reports no version", async () => {
    mockVersion = null;

    await recordFirstVersion();

    expect(mockSetItemSync).not.toHaveBeenCalled();
    expect(mockLog.w).toHaveBeenCalledTimes(1);
  });
});

describe("readers", () => {
  it("return null before any record exists", () => {
    expect(getStartMajor()).toBeNull();
    expect(getStartDates()).toBeNull();
  });

  it("give an upgrader's start major, and the exact and estimated dates apart", async () => {
    seedUpgrader();
    await recordFirstVersion();

    expect(getStartMajor()).toBe(2);
    expect(getStartDates()).toEqual({
      recordedAt: stored().recordedAt,
      estimatedStart: {
        estimatedAt: INSTALLED.toISOString(),
        source: ESTIMATE_SOURCE.INSTALL_TIME,
      },
    });
  });

  it("give a new install's major and no estimate", async () => {
    await recordFirstVersion();

    expect(getStartMajor()).toBe(3);
    expect(getStartDates()).toEqual({ recordedAt: stored().recordedAt, estimatedStart: null });
  });

  it("give no major for an unknown start", async () => {
    mockStore[PRIOR_STATE_KEY.SESSION_VERSION] = "3.0.0";
    await recordFirstVersion();

    expect(getStartMajor()).toBeNull();
  });
});

describe("diagnostic report", () => {
  it("carries the stored record in its own section", async () => {
    await recordFirstVersion();

    const section = await reportSection?.();
    expect(section).toContain("start: new install on 3.0.0");
  });

  it("still yields a section for a corrupt stored record", async () => {
    mockStore[FIRST_VERSION_KEY] = "{not json";

    await expect(reportSection?.()).resolves.toBe("(unreadable record)");
  });
});
