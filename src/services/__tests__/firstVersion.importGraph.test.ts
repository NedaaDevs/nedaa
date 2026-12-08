import { FIRST_VERSION_KEY, PRIOR_STATE_KEY } from "@/constants/FirstVersion";

const mockWrites: string[] = [];

jest.mock("expo-sqlite/kv-store", () => {
  const actual = jest.requireActual("@/test-helpers/memoryKvStore");
  const storage = actual.memoryKvStoreModule.default;
  const record =
    <A extends unknown[], R>(write: (key: string, ...rest: A) => R) =>
    (key: string, ...rest: A): R => {
      mockWrites.push(key);
      return write(key, ...rest);
    };
  const recording = {
    ...storage,
    setItemSync: record(storage.setItemSync),
    setItemAsync: record(storage.setItemAsync),
    setItem: record(storage.setItem),
  };
  return { ...actual.memoryKvStoreModule, default: recording };
});

jest.mock("expo-application", () => ({
  nativeApplicationVersion: "3.0.0",
  getInstallationTimeAsync: () => Promise.resolve(0),
}));

const PRIOR_KEYS: readonly string[] = Object.values(PRIOR_STATE_KEY);

describe("the launch module's import graph", () => {
  it("writes no key the install is classified from before the record", async () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- evaluates it here
      require("@/services/firstVersionAtLaunch");
    });
    await new Promise((resolve) => setImmediate(resolve));

    const recordAt = mockWrites.indexOf(FIRST_VERSION_KEY);
    expect(recordAt).toBeGreaterThanOrEqual(0);
    expect(mockWrites.slice(0, recordAt).filter((key) => PRIOR_KEYS.includes(key))).toEqual([]);
  });
});
