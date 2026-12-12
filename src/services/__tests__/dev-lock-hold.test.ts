import { holdPrayerDbWriteLock } from "@/services/dev-lock-hold";

const mockExec = jest.fn<Promise<void>, [string]>(() => Promise.resolve());
jest.mock("@/services/db", () => ({
  sharedDb: {
    run: <T>(operation: (db: { execAsync: typeof mockExec }) => Promise<T>) =>
      operation({ execAsync: mockExec }),
  },
}));
jest.mock("expo-alarm", () => ({ holdAlarmDbWriteLock: jest.fn() }));

const BEGIN = "BEGIN IMMEDIATE";
const ROLLBACK = "ROLLBACK";

beforeEach(() => {
  jest.useFakeTimers();
  mockExec.mockClear();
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
  });
});
