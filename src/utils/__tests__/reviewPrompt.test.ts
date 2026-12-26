import { RATING_GAP_MS, RATING_MOMENT } from "@/constants/FeedbackPrompts";
import {
  FIRST_VERSION_KEY,
  FIRST_VERSION_ORIGIN,
  FIRST_VERSION_SCHEMA,
  PRIOR_STATE_KEY,
} from "@/constants/FirstVersion";
import {
  LAST_ASKED_AT_KEY,
  LAST_PROMPTED_VERSION_KEY,
  RATING_RESULT,
} from "@/constants/ReviewPrompt";
import { useDebugModeStore } from "@/stores/debugMode";
import { useFeedbackPromptsStore } from "@/stores/feedbackPrompts";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { localDay } from "@/utils/feedbackPromptRules";
import { promptReviewIfEligible, trackAppSession } from "@/utils/reviewPrompt";

let mockVersion = "3.0.1";
const mockRequestReview = jest.fn(() => Promise.resolve());
const mockHasAction = jest.fn(() => Promise.resolve(true));

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

jest.mock("expo-application", () => ({
  get nativeApplicationVersion() {
    return mockVersion;
  },
}));

jest.mock("expo-store-review", () => ({
  hasAction: () => mockHasAction(),
  requestReview: () => mockRequestReview(),
}));

const NOW = new Date("2027-02-10T12:00:00.000Z");

const START = {
  [FIRST_VERSION_ORIGIN.NEW_INSTALL]: {
    origin: FIRST_VERSION_ORIGIN.NEW_INSTALL,
    major: 3,
    version: "3.0.1",
  },
  [FIRST_VERSION_ORIGIN.UPGRADE]: {
    origin: FIRST_VERSION_ORIGIN.UPGRADE,
    major: 2,
    lastPriorVersion: "2.10.12",
    setupCompleted: true,
    estimatedStart: null,
  },
  [FIRST_VERSION_ORIGIN.UNKNOWN]: { origin: FIRST_VERSION_ORIGIN.UNKNOWN },
};

const startAs = (origin: keyof typeof START) => {
  const since = "2027-01-01T00:00:00.000Z";
  memoryKv.set(
    FIRST_VERSION_KEY,
    JSON.stringify({
      schema: FIRST_VERSION_SCHEMA,
      start: START[origin],
      recordedAt: since,
      majors: [{ major: 3, version: "3.0.1", firstSeenAt: since }],
    })
  );
};

const launch = async (times: number) => {
  for (let i = 0; i < times; i++) await trackAppSession();
};

const runPrompt = async (mayAsk = () => true) => {
  const pending = promptReviewIfEligible(RATING_MOMENT.ATHKAR, mayAsk);
  await jest.advanceTimersByTimeAsync(2500);
  return pending;
};

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  resetMemoryKv();
  mockVersion = "3.0.1";
  mockRequestReview.mockReset().mockResolvedValue(undefined);
  mockHasAction.mockReset().mockResolvedValue(true);
  useFeedbackPromptsStore.getState().reset();
  useDebugModeStore.setState({ isEnabled: true });
  startAs(FIRST_VERSION_ORIGIN.NEW_INSTALL);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("trackAppSession", () => {
  it("counts launches on one version", async () => {
    await launch(3);
    expect(memoryKv.get(PRIOR_STATE_KEY.SESSION_COUNT)).toBe("3");
    expect(memoryKv.get(PRIOR_STATE_KEY.SESSION_VERSION)).toBe("3.0.1");
  });

  it("resets the count when the app version changes", async () => {
    await launch(9);
    mockVersion = "3.1.0";
    await launch(1);

    expect(memoryKv.get(PRIOR_STATE_KEY.SESSION_COUNT)).toBe("1");
    expect(memoryKv.get(PRIOR_STATE_KEY.SESSION_VERSION)).toBe("3.1.0");
  });
});

describe("promptReviewIfEligible", () => {
  it("asks a new install, and marks the version and the time", async () => {
    await expect(runPrompt()).resolves.toBe(RATING_RESULT.ASKED);

    expect(mockRequestReview).toHaveBeenCalledTimes(1);
    expect(memoryKv.get(LAST_PROMPTED_VERSION_KEY)).toBe("3.0.1");
    expect(Number(memoryKv.get(LAST_ASKED_AT_KEY))).toBeGreaterThan(NOW.getTime());
  });

  it.each([FIRST_VERSION_ORIGIN.UPGRADE, FIRST_VERSION_ORIGIN.UNKNOWN] as const)(
    "never asks a device that started as %s",
    async (origin) => {
      startAs(origin);
      await launch(50);
      await expect(runPrompt()).resolves.toBe(RATING_RESULT.SKIPPED);
      expect(mockRequestReview).not.toHaveBeenCalled();
    }
  );

  it("never asks a device with no record", async () => {
    memoryKv.delete(FIRST_VERSION_KEY);
    await runPrompt();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it("asks once on a version", async () => {
    await runPrompt();
    await runPrompt();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it("asks on a later version after 120 days and 5 launches", async () => {
    await runPrompt();
    mockVersion = "3.1.0";
    await launch(5);
    await runPrompt();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);

    jest.setSystemTime(NOW.getTime() + RATING_GAP_MS + 10_000);
    await runPrompt();
    expect(mockRequestReview).toHaveBeenCalledTimes(2);
  });

  it("asks nobody who moved on during the wait, and leaves the version unmarked", async () => {
    await expect(runPrompt(() => false)).resolves.toBe(RATING_RESULT.SKIPPED);
    expect(mockRequestReview).not.toHaveBeenCalled();
    expect(memoryKv.has(LAST_PROMPTED_VERSION_KEY)).toBe(false);
  });

  it("keeps off a day the new-user card showed", async () => {
    useFeedbackPromptsStore.getState().noteMoreShown(localDay(NOW));
    await runPrompt();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it("marks the version even when the request rejects", async () => {
    mockRequestReview.mockRejectedValueOnce(new Error("no dialog"));
    await runPrompt();
    expect(memoryKv.get(LAST_PROMPTED_VERSION_KEY)).toBe("3.0.1");

    await runPrompt();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it("leaves the version unmarked when the store has no dialog", async () => {
    mockHasAction.mockResolvedValue(false);
    await expect(runPrompt()).resolves.toBe(RATING_RESULT.UNAVAILABLE);

    expect(mockRequestReview).not.toHaveBeenCalled();
    expect(memoryKv.has(LAST_PROMPTED_VERSION_KEY)).toBe(false);
  });

  it("asks and stores nothing with debug mode off", async () => {
    useDebugModeStore.setState({ isEnabled: false });
    const before = new Map(memoryKv);
    await runPrompt();
    expect(mockHasAction).not.toHaveBeenCalled();
    expect(new Map(memoryKv)).toEqual(before);
  });
});
