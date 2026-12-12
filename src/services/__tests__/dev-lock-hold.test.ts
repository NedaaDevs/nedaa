import { holdPrayerDbWriteLock } from "@/services/dev-lock-hold";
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

beforeEach(() => {
  jest.useFakeTimers();
  mockExec.mockClear();
  mockClose.mockClear();
});

afterEach(() => jest.useRealTimers());

describe("holdPrayerDbWriteLock", () => {
  it("takes the write lock, holds it for the seconds given, then rolls back", async () => {
    const held = holdPrayerDbWriteLock(30);
    await jest.advanceTimersByTimeAsync(0);
    expect(mockExec.mock.calls).toEqual([[BEGIN]]);

    await jest.advanceTimersByTimeAsync(29_999);
    expect(mockExec.mock.calls).toEqual([[BEGIN]]);

    await jest.advanceTimersByTimeAsync(1);
    await held;
    expect(mockExec.mock.calls).toEqual([[BEGIN], [ROLLBACK]]);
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
});
