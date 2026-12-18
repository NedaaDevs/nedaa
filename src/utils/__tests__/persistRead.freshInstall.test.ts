import { LOG_EVENT } from "@/constants/LogEvents";
import type { useAppStore as AppStore } from "@/stores/app";
import type { AppLogger as Logger } from "@/utils/appLogger";

// jest.setup.js mocks expo-sqlite/kv-store with nothing saved: a fresh install.
type Persisted = { persist: { hasHydrated: () => boolean } };

/** The stores the first frame and the onboarding column wait on. */
const GATE_STORES = [
  ["@/stores/app", "useAppStore"],
  ["@/stores/preferences", "usePreferencesStore"],
  ["@/stores/location", "useLocationStore"],
  ["@/stores/prayerTimes", "usePrayerTimesStore"],
  ["@/stores/quran", "useQuranStore"],
  ["@/stores/debugMode", "useDebugModeStore"],
] as const;
const LOGGER = "@/utils/appLogger";
const STORE_PATHS = GATE_STORES.map(([path]) => path);

// The logger's import creates the debug store, which reads synchronously.
const LOAD_ORDERS = {
  "logger first": [LOGGER, ...STORE_PATHS],
  "stores first": [...STORE_PATHS, LOGGER],
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe.each(Object.entries(LOAD_ORDERS))("a fresh install, %s", (_order, paths) => {
  it("hydrates every gate store and reports no failed read", async () => {
    const loaded = new Map<string, Record<string, unknown>>();
    const failures: unknown[] = [];
    // Async isolation keeps the registry for the deferred log's lazy require.
    await jest.isolateModulesAsync(async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      for (const path of paths) loaded.set(path, require(path));
      // A failed read logs from a microtask, so the spy still hears it.
      const { AppLogger } = loaded.get(LOGGER) as { AppLogger: typeof Logger };
      jest.spyOn(AppLogger, "event").mockImplementation((logged, fields) => {
        if (logged === LOG_EVENT.PERSIST_HYDRATE_FAILED) failures.push(fields);
      });
      await settle();
    });

    for (const [path, name] of GATE_STORES) {
      const store = loaded.get(path)?.[name] as Persisted;
      expect([name, store.persist.hasHydrated()]).toEqual([name, true]);
    }
    const app = loaded.get("@/stores/app")?.useAppStore as typeof AppStore;
    expect(app.getState().hasHydrated).toBe(true);
    expect(failures).toEqual([]);
  });
});
