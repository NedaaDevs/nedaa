import { describe, expect, test } from "bun:test";
import { createExitCleanup } from "./exit.ts";

const fakeProcess = () => {
  const handlers = new Map<string, () => void>();
  const exits: number[] = [];
  return {
    handlers,
    exits,
    io: {
      once: (signal: string, handler: () => void) => void handlers.set(signal, handler),
      exit: (code: number) => void exits.push(code),
    },
  };
};

describe("restoreOnExit", () => {
  test("restores once, when the run finishes", async () => {
    const proc = fakeProcess();
    const restoreOnExit = createExitCleanup(proc.io);
    let restored = 0;
    const finish = restoreOnExit(async () => {
      restored += 1;
    });
    await finish();
    await finish();
    expect(restored).toBe(1);
  });

  test("waits for every pending restore before Ctrl-C exits", async () => {
    const proc = fakeProcess();
    const restoreOnExit = createExitCleanup(proc.io);
    const done: string[] = [];
    restoreOnExit(async () => {
      await Promise.resolve();
      done.push("driver");
    });
    restoreOnExit(async () => {
      done.push("status bar");
    });
    proc.handlers.get("SIGINT")?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done.sort()).toEqual(["driver", "status bar"]);
    expect(proc.exits).toEqual([1]);
  });

  test("skips a restore that already ran, and still exits if one fails", async () => {
    const proc = fakeProcess();
    const restoreOnExit = createExitCleanup(proc.io);
    let restored = 0;
    const finish = restoreOnExit(async () => {
      restored += 1;
    });
    restoreOnExit(async () => {
      throw new Error("simulator gone");
    });
    await finish();
    proc.handlers.get("SIGTERM")?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(restored).toBe(1);
    expect(proc.exits).toEqual([1]);
  });
});
