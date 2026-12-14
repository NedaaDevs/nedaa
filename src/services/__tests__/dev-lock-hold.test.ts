import { AppState, type AppStateStatus } from "react-native";

import { holdPrayerDbWriteLock } from "@/services/dev-lock-hold";
import { APP_STATE } from "@/constants/AppState";
import { restoreAppState, setAppState } from "@/test-helpers/appStateMock";
import { LockHoldStuckError } from "@/utils/lockHolder";

const mockExec = jest.fn<Promise<void>, [string]>(() => Promise.resolve());
const mockClose = jest.fn<Promise<void>, []>(() => Promise.resolve());
jest.mock("@/services/db", () => ({
  sharedDb: {
    run: <T>(operation: (db: { execAsync: typeof mockExec }) => Promise<T>) =>
      operation({ execAsync: mockExec }),
    close: () => mockClose(),
  },
}));
jest.mock("expo-alarm", () => ({ holdAlarmDbWriteLock: jest.fn() }));

const BEGIN = "BEGIN IMMEDIATE";
const ROLLBACK = "ROLLBACK";

type StateListener = (state: AppStateStatus) => void;
const stateListeners = new Set<StateListener>();
const mockRemove = jest.fn();
/** Moves the app to `state`, as iOS reports it. */
const moveTo = (state: AppStateStatus) => stateListeners.forEach((listener) => listener(state));

beforeEach(() => {
  stateListeners.clear();
  mockRemove.mockClear();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    stateListeners.add(listener as StateListener);
    return {
      remove: () => {
        mockRemove();
        stateListeners.delete(listener as StateListener);
      },
    };
  });
  jest.useFakeTimers();
  mockExec.mockClear();
  mockClose.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
  restoreAppState();
});

describe("holdPrayerDbWriteLock", () => {
  it("takes the write lock, holds it for the seconds given, then rolls back", async () => {
    const held = holdPrayerDbWriteLock(30);
    await jest.advanceTimersByTimeAsync(0);
    expect(mockExec.mock.calls).toEqual([[BEGIN]]);

    await jest.advanceTimersByTimeAsync(29_999);
    expect(mockExec.mock.calls).toEqual([[BEGIN]]);

    await jest.advanceTimersByTimeAsync(1);
    await expect(held).resolves.toEqual({ cutShort: false });
    expect(mockExec.mock.calls).toEqual([[BEGIN], [ROLLBACK]]);
    expect(stateListeners.size).toBe(0);
  });

  // iOS kills an app suspended with an App Group lock held (0xdead10cc).
  it("rolls back as soon as the app goes to the background", async () => {
    const held = holdPrayerDbWriteLock(600);
    await jest.advanceTimersByTimeAsync(0);
    moveTo("inactive");
    await jest.advanceTimersByTimeAsync(0);
    expect(mockExec.mock.calls).toEqual([[BEGIN]]);

    moveTo("background");
    await expect(held).resolves.toEqual({ cutShort: true });
    expect(mockExec.mock.calls).toEqual([[BEGIN], [ROLLBACK]]);
    expect(mockRemove).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  // No change event comes for a state the app is already in.
  it("rolls back at once when the hold starts in the background", async () => {
    setAppState(APP_STATE.BACKGROUND);
    const held = holdPrayerDbWriteLock(600);
    await jest.advanceTimersByTimeAsync(0);
    await expect(held).resolves.toEqual({ cutShort: true });
    expect(mockExec.mock.calls).toEqual([[BEGIN], [ROLLBACK]]);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("rolls nothing back when the lock is never taken", async () => {
    mockExec.mockRejectedValueOnce(new Error("database is locked"));
    await expect(holdPrayerDbWriteLock(30)).rejects.toThrow("database is locked");
    expect(mockExec.mock.calls).toEqual([[BEGIN]]);
    expect(mockClose).not.toHaveBeenCalled();
  });

  // Closing would drop writes queued during the hold that resolved as saved.
  it("fails as stuck and leaves the connection open when the rollback fails", async () => {
    mockExec.mockResolvedValueOnce().mockRejectedValueOnce(new Error("disk I/O error"));
    const held = holdPrayerDbWriteLock(1);
    const failed = expect(held).rejects.toBeInstanceOf(LockHoldStuckError);
    const named = expect(held).rejects.toMatchObject({
      message: expect.stringContaining("disk I/O error"),
    });
    await jest.advanceTimersByTimeAsync(1_000);
    await failed;
    await named;
    expect(mockExec.mock.calls).toEqual([[BEGIN], [ROLLBACK]]);
    expect(mockClose).not.toHaveBeenCalled();
  });

  it("keeps the end of a hold cut short whose rollback failed", async () => {
    mockExec.mockResolvedValueOnce().mockRejectedValueOnce(new Error("disk I/O error"));
    const held = holdPrayerDbWriteLock(600);
    const failed = expect(held).rejects.toMatchObject({ end: { cutShort: true } });
    await jest.advanceTimersByTimeAsync(0);
    moveTo("background");
    await failed;
  });
});
