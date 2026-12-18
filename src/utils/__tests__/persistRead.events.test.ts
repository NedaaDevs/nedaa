import { readFileSync, readdirSync } from "node:fs";
import { createStore } from "zustand/vanilla";
import { createJSONStorage, persist, type StorageValue } from "zustand/middleware";

import { LOG_EVENT } from "@/constants/LogEvents";
import { PERSIST_FAILURE, PERSIST_STORE } from "@/constants/logEvents/persist";
import { AppLogger } from "@/utils/appLogger";
import { withPersistReadLog } from "@/utils/persistRead";

jest.mock("@/utils/appLogger", () => ({ AppLogger: { event: jest.fn() } }));

const event = jest.mocked(AppLogger.event);
const defaults = { count: 0 };
const storeDir = new URL("file://" + process.cwd() + "/src/stores/");
const persistedFiles = readdirSync(storeDir)
  .filter((file) => file.endsWith(".ts"))
  .map((file) => readFileSync(new URL(file, storeDir), "utf8"))
  .filter((source) => /\bpersist\(/.test(source));

beforeEach(() => event.mockReset());

it("wires every persisted store through the reporting options", () => {
  expect(persistedFiles).toHaveLength(Object.keys(PERSIST_STORE).length);
  for (const source of persistedFiles) expect(source).toMatch(/withPersistReadLog\(\{/);
});

it.each(Object.values(PERSIST_STORE))(
  "reports corrupt JSON for %s and retains defaults",
  async (name) => {
    const afterRead = jest.fn();
    const store = createStore<typeof defaults>()(
      persist(
        () => defaults,
        withPersistReadLog({
          name,
          storage: createJSONStorage(() => ({
            getItem: () => "{private",
            setItem: jest.fn(),
            removeItem: jest.fn(),
          })),
          onRehydrateStorage: () => afterRead,
        })
      )
    );
    await Promise.resolve();
    expect(event).toHaveBeenCalledWith(
      LOG_EVENT.PERSIST_HYDRATE_FAILED,
      { store: name, kind: PERSIST_FAILURE.READ, version: -1 },
      undefined
    );
    expect(afterRead).toHaveBeenCalledWith(undefined, expect.any(SyntaxError));
    expect(store.getState()).toEqual(defaults);
  }
);

it("keeps the original asynchronous migration error when logging throws", async () => {
  const failure = new Error("migration rejected");
  event.mockImplementation(() => {
    throw new Error("logger rejected");
  });
  const afterRead = jest.fn();
  const store = createStore<typeof defaults>()(
    persist(
      () => defaults,
      withPersistReadLog({
        name: PERSIST_STORE.APP,
        version: 2,
        storage: createJSONStorage(() => ({
          getItem: async () => '{"state":{"count":42},"version":1}',
          setItem: jest.fn(),
          removeItem: jest.fn(),
        })),
        migrate: async () => {
          throw failure;
        },
        onRehydrateStorage: () => afterRead,
        skipHydration: true,
      })
    )
  );

  await store.persist.rehydrate();

  await Promise.resolve();
  expect(event).toHaveBeenCalledWith(
    LOG_EVENT.PERSIST_HYDRATE_FAILED,
    { store: PERSIST_STORE.APP, kind: PERSIST_FAILURE.MIGRATION, version: 1 },
    undefined
  );
  expect(afterRead).toHaveBeenCalledWith(undefined, failure);
  expect(store.getState()).toEqual(defaults);
  expect(store.persist.hasHydrated()).toBe(false);
});

it("reports a malformed envelope without changing the result of hydration", async () => {
  const store = createStore<typeof defaults>()(
    persist(
      () => defaults,
      withPersistReadLog({
        name: PERSIST_STORE.APP,
        storage: createJSONStorage(() => ({
          getItem: () => '{"version":0}',
          setItem: jest.fn(),
          removeItem: jest.fn(),
        })),
      })
    )
  );

  await Promise.resolve();
  expect(store.getState()).toEqual(defaults);
  expect(store.persist.hasHydrated()).toBe(true);
  expect(event).toHaveBeenCalledWith(
    LOG_EVENT.PERSIST_HYDRATE_FAILED,
    { store: PERSIST_STORE.APP, kind: PERSIST_FAILURE.READ, version: 0 },
    undefined
  );
});

it("observes a read that resolves through a thenable", async () => {
  const saved: StorageValue<typeof defaults> = { state: { count: 1 }, version: 1 };
  const read: PromiseLike<StorageValue<typeof defaults> | null> = {
    then: (...handlers) => Promise.resolve(saved).then(...handlers),
  };
  createStore<typeof defaults>()(
    persist(
      () => defaults,
      withPersistReadLog({
        name: PERSIST_STORE.APP,
        storage: { getItem: () => read, setItem: jest.fn(), removeItem: jest.fn() },
      })
    )
  );

  await Promise.resolve();
  await Promise.resolve();
  expect(event).toHaveBeenCalledWith(
    LOG_EVENT.PERSIST_HYDRATE_FAILED,
    { store: PERSIST_STORE.APP, kind: PERSIST_FAILURE.MIGRATION, version: 1 },
    undefined
  );
});

it.each([
  ["a JSON primitive", "5", defaults],
  ["a non-callable then", '{"state":{"count":1},"version":0,"then":false}', { count: 1 }],
])("reads %s on the synchronous path", async (_case, raw, expected) => {
  const store = createStore<typeof defaults>()(
    persist(
      () => defaults,
      withPersistReadLog({
        name: PERSIST_STORE.APP,
        storage: createJSONStorage(() => ({
          getItem: () => raw,
          setItem: jest.fn(),
          removeItem: jest.fn(),
        })),
      })
    )
  );

  await Promise.resolve();
  expect(store.persist.hasHydrated()).toBe(true);
  expect(store.getState()).toEqual(expected);
});
