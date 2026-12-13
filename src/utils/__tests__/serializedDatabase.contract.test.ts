import type * as ExpoSQLite from "expo-sqlite";

import { BackgroundTimeExpiredError } from "@/utils/backgroundTime";
import { createSerializedDatabase } from "@/utils/serializedDatabase";

// The gate calls the real class with the gated connection as `this`: a private
// field there would throw, and an arrow-field method would skip the gate.
const { SQLiteDatabase } = jest.requireActual<typeof ExpoSQLite>("expo-sqlite");

jest.mock("@/utils/appLogger", () => {
  const log = { d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => log } };
});

// Background time whose expiry the test fires by hand.
const makeTime = () => {
  const listeners = new Set<() => void>();
  return {
    begin: jest.fn((_name: string): number | null => 7),
    end: jest.fn(),
    onExpire: jest.fn((listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    expire: () => listeners.forEach((listener) => listener()),
  };
};

// The native handle the class drives: each SQL it executes, in order.
const makeNative = () => {
  const executed: string[] = [];
  const native = {
    execAsync: jest.fn(async (sql: string) => {
      executed.push(sql);
    }),
    interruptSync: jest.fn(),
    isInTransactionSync: jest.fn(() => false),
    closeAsync: jest.fn(async () => {}),
  };
  return { native, executed };
};

type NativeHandle = ConstructorParameters<typeof SQLiteDatabase>[2];

const open = (native: ReturnType<typeof makeNative>["native"]) =>
  new SQLiteDatabase(":memory:", {}, native as unknown as NativeHandle);

it("runs the real class's execAsync and withTransactionAsync through the gate", async () => {
  const { native, executed } = makeNative();
  const database = createSerializedDatabase(async () => open(native), makeTime());
  await database.run(async (db) => {
    await db.execAsync("CREATE TABLE t (x)");
    await db.withTransactionAsync(async () => {
      await db.execAsync("INSERT INTO t VALUES (1)");
    });
  });
  expect(executed).toEqual(["CREATE TABLE t (x)", "BEGIN", "INSERT INTO t VALUES (1)", "COMMIT"]);
});

// The class's own COMMIT reaches native only through the gate.
it("gates the statements the real class issues inside withTransactionAsync", async () => {
  const { native, executed } = makeNative();
  const time = makeTime();
  const database = createSerializedDatabase(async () => open(native), time);
  const result = database.run((db) =>
    db.withTransactionAsync(async () => {
      await db.execAsync("INSERT INTO t VALUES (1)");
      time.expire();
    })
  );
  await expect(result).rejects.toBeInstanceOf(BackgroundTimeExpiredError);
  expect(executed).toEqual(["BEGIN", "INSERT INTO t VALUES (1)"]);
});
