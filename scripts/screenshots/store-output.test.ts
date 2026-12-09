import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { sweepStale } from "./store-output.ts";

const tmpDirs: string[] = [];
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const storeDir = (files: string[]) => {
  const dir = mkdtempSync(path.join(tmpdir(), "store-output-"));
  tmpDirs.push(dir);
  for (const file of files) writeFileSync(path.join(dir, file), "png");
  return dir;
};

describe("sweepStale", () => {
  test("removes this device's numbered shots the plan no longer writes", () => {
    const dir = storeDir([
      "01-prayer-times-iphone-6.9.png",
      "02-quran-iphone-6.9.png",
      "09-tools-iphone-6.9.png",
    ]);
    const removed = sweepStale(dir, {
      suffix: "-iphone-6.9",
      keep: ["01-prayer-times-iphone-6.9.png"],
    });
    expect(removed.map((f) => path.basename(f)).sort()).toEqual([
      "02-quran-iphone-6.9.png",
      "09-tools-iphone-6.9.png",
    ]);
    expect(readdirSync(dir)).toEqual(["01-prayer-times-iphone-6.9.png"]);
  });

  test("leaves other devices, other names and folders alone", () => {
    const dir = storeDir(["02-quran-ipad-13.png", "featureGraphic.png", "notes.txt"]);
    mkdirSync(path.join(dir, "02-quran-iphone-6.9.png"));
    const removed = sweepStale(dir, { suffix: "-iphone-6.9", keep: [] });
    expect(removed).toEqual([]);
    expect(readdirSync(dir).sort()).toEqual([
      "02-quran-ipad-13.png",
      "02-quran-iphone-6.9.png",
      "featureGraphic.png",
      "notes.txt",
    ]);
  });

  test("with no device suffix, sweeps every numbered shot not kept", () => {
    const dir = storeDir(["01-prayer-times.png", "02-reliable-alarms.png", "featureGraphic.png"]);
    sweepStale(dir, { suffix: "", keep: ["01-prayer-times.png"] });
    expect(readdirSync(dir).sort()).toEqual(["01-prayer-times.png", "featureGraphic.png"]);
  });

  test("a missing folder sweeps nothing", () => {
    const dir = storeDir([]);
    const missing = path.join(dir, "absent");
    expect(sweepStale(missing, { suffix: "", keep: [] })).toEqual([]);
    expect(existsSync(missing)).toBe(false);
  });
});
