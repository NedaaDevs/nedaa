import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { CaptureDriver } from "./capture/driver";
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
