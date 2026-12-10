import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { createAndroidDriver } from "./capture/android";
import type { CaptureDriver } from "./capture/driver";
import { PLATFORM, type Target } from "./devices";
import { captureFilm } from "./run";
import { SHOTS, type Shot } from "./shots";

const found = SHOTS.find((s) => s.id === "prayer-countdown")!;
const shot: Shot = { ...found, steps: found.steps ?? [] };
const target = { platform: "ios", serial: "sim-1", device: "store-captures-2" } as never;
const request = { screen: shot.screen, locale: "en", theme: "light", steps: [] } as never;

// A driver whose recording writes the file before stop fails, when asked to.
const filmDriver = (fails: { steps?: boolean; stop?: boolean }): CaptureDriver =>
  ({
    open: async () => {},
    waitUntilReady: async () => {},
    waitUntilStepsDone: async () => {
      if (fails.steps) {
        throw new Error("prayer-countdown (prayer-times/en/light): the clock did not run");
      }
    },
    startRecording: async (_target: unknown, outPath: string) => ({
      stop: async () => {
        writeFileSync(outPath, "film");
        if (fails.stop) throw new Error("the recorder did not stop");
      },
    }),
  }) as unknown as CaptureDriver;

const filmOut = () => path.join(mkdtempSync(path.join(tmpdir(), "film-")), "prayer-countdown.mp4");

describe("a film", () => {
  test("that fails keeps no file, finished or partial", async () => {
    const out = filmOut();

    await expect(
      captureFilm({ driver: filmDriver({ steps: true }), shot, request, target, out })
    ).rejects.toThrow("the clock did not run");
    expect(existsSync(out)).toBe(false);
    expect(existsSync(`${out}.new.mp4`)).toBe(false);
  });

  test("whose recorder fails to stop keeps no file", async () => {
    const out = filmOut();

    await expect(
      captureFilm({ driver: filmDriver({ stop: true }), shot, request, target, out })
    ).rejects.toThrow("the recorder did not stop");
    expect(existsSync(out)).toBe(false);
    expect(existsSync(`${out}.new.mp4`)).toBe(false);
  });

  test("reports the step that failed, not the stop after it", async () => {
    const out = filmOut();

    await expect(
      captureFilm({ driver: filmDriver({ steps: true, stop: true }), shot, request, target, out })
    ).rejects.toThrow("the clock did not run");
    expect(existsSync(`${out}.new.mp4`)).toBe(false);
  });
});

describe("a film on Android", () => {
  test("is refused in plain words, with no recording started", async () => {
    const calls: string[] = [];
    const driver = createAndroidDriver({
      adb: {
        run: async (_serial, args) => (calls.push(args.join(" ")), ""),
        bytes: async (_serial, args) => (calls.push(args.join(" ")), Buffer.alloc(0)),
      },
      now: () => 0,
      sleep: async () => {},
      writeFile: async () => {},
    });
    const android: Target = {
      platform: PLATFORM.ANDROID,
      serial: "emulator-5554",
      name: "Capture_Emulator",
      model: "Capture_Emulator",
      running: true,
    };
    const out = filmOut();

    await expect(captureFilm({ driver, shot, request, target: android, out })).rejects.toThrow(
      "films are not supported on android: prayer-countdown is a film; take stills only there"
    );
    expect(calls).toEqual([]);
    expect(existsSync(`${out}.new.mp4`)).toBe(false);
  });
});
