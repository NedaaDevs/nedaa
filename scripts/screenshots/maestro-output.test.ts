import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { captureInto } from "./maestro-output.ts";

const tmpDirs: string[] = [];
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const target = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "maestro-output-"));
  tmpDirs.push(dir);
  return { dir, out: path.join(dir, "today.png") };
};

const writeShot = (scratch: string, stem: string, body: string) => {
  const nested = path.join(scratch, "2026-12-09", "shot");
  mkdirSync(nested, { recursive: true });
  writeFileSync(path.join(nested, `${stem}.png`), body);
};

describe("captureInto", () => {
  test("moves the nested capture to the target and removes the scratch dir", () => {
    const { dir, out } = target();
    captureInto(out, (scratch, stem) => writeShot(scratch, stem, "fresh"));
    expect(readFileSync(out, "utf8")).toBe("fresh");
    expect(readdirSync(dir)).toEqual(["today.png"]);
  });

  test("replaces an earlier capture and leaves no copy of it", () => {
    const { dir, out } = target();
    writeFileSync(out, "old");
    captureInto(out, (scratch, stem) => writeShot(scratch, stem, "fresh"));
    expect(readFileSync(out, "utf8")).toBe("fresh");
    expect(readdirSync(dir)).toEqual(["today.png"]);
  });

  test("a run that writes nothing fails and keeps the earlier capture", () => {
    const { dir, out } = target();
    writeFileSync(out, "old");
    expect(() => captureInto(out, () => {})).toThrow(/did not produce/);
    expect(readFileSync(out, "utf8")).toBe("old");
    expect(readdirSync(dir)).toEqual(["today.png"]);
  });

  test("a throwing run keeps the earlier capture and removes the scratch dir", () => {
    const { dir, out } = target();
    writeFileSync(out, "old");
    expect(() =>
      captureInto(out, () => {
        throw new Error("maestro failed");
      })
    ).toThrow("maestro failed");
    expect(readFileSync(out, "utf8")).toBe("old");
    expect(readdirSync(dir)).toEqual(["today.png"]);
  });

  test("a failed first capture leaves nothing behind", () => {
    const { dir, out } = target();
    expect(() => captureInto(out, () => {})).toThrow(/did not produce/);
    expect(readdirSync(dir)).toEqual([]);
  });
});
