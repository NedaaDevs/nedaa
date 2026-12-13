import { Platform } from "react-native";

import { LOCK_HOLD_MAX_SECONDS } from "@/constants/DevLockHold";
import { PlatformType } from "@/enums/app";

type Runner = (seconds: number) => Promise<unknown>;

const mockExec = jest.fn<Promise<void>, [string]>(() => Promise.resolve());
jest.mock("@/services/db", () => ({
  sharedDb: {
    run: <T>(operation: (db: { execAsync: typeof mockExec }) => Promise<T>) =>
      operation({ execAsync: mockExec }),
    close: () => Promise.resolve(),
  },
}));

const nativeHold = jest.fn<Promise<{ cutShort: boolean }>, [number]>(() =>
  Promise.resolve({ cutShort: false })
);

/** Both runners, the alarm one over a native module that has the debug hold. */
const loadRunners = (): Record<"alarm" | "prayer", Runner> => {
  jest.doMock("expo-modules-core", () => ({
    ...jest.requireActual("expo-modules-core"),
    requireOptionalNativeModule: () => ({ debugHoldAlarmDbWriteLock: nativeHold }),
  }));
  let runners: Record<"alarm" | "prayer", Runner> | undefined;
  jest.isolateModules(() => {
    const alarm = jest.requireActual<typeof import("expo-alarm")>("expo-alarm");
    const service = jest.requireActual<typeof import("@/services/dev-lock-hold")>(
      "@/services/dev-lock-hold"
    );
    runners = { alarm: alarm.holdAlarmDbWriteLock, prayer: service.holdPrayerDbWriteLock };
  });
  return runners!;
};

/** Whether the runner reached its database, or refused before touching it. */
const reaches = async (run: Runner, seconds: number): Promise<boolean> => {
  nativeHold.mockClear();
  mockExec.mockClear();
  const settled = run(seconds).then(
    () => null,
    (error: unknown) => error
  );
  await jest.advanceTimersByTimeAsync(0);
  const touched = nativeHold.mock.calls.length + mockExec.mock.calls.length > 0;
  if (!touched) expect(await settled).toBeInstanceOf(Error);
  return touched;
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.replaceProperty(Platform, "OS", PlatformType.IOS);
});

afterEach(() => {
  jest.useRealTimers();
  jest.dontMock("expo-modules-core");
  jest.resetModules();
});

// The holder treats both runners alike, so both take the same seconds.
describe("the two hold runners share one seconds contract", () => {
  const refused = [Number.NaN, Infinity, -Infinity, 0, -1, LOCK_HOLD_MAX_SECONDS + 1];
  const taken = [0.5, 1, 60, LOCK_HOLD_MAX_SECONDS];

  it.each(refused)("both refuse %p without touching a database", async (seconds) => {
    const { alarm, prayer } = loadRunners();
    expect(await reaches(alarm, seconds)).toBe(false);
    expect(await reaches(prayer, seconds)).toBe(false);
  });

  it.each(taken)("both take %p", async (seconds) => {
    const { alarm, prayer } = loadRunners();
    expect(await reaches(alarm, seconds)).toBe(true);
    expect(await reaches(prayer, seconds)).toBe(true);
  });
});
