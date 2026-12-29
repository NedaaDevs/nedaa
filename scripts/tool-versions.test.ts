import { describe, expect, test } from "bun:test";
import path from "node:path";
import easJson from "../eas.json";

const ROOT = path.join(import.meta.dir, "..");
const read = (file: string) => Bun.file(path.join(ROOT, file)).text();

describe("tool versions", () => {
  test.each(["development", "preview", "production"] as const)(
    "the %s profile builds with the repo's Bun",
    async (profile) => {
      expect(easJson.build[profile].bun).toBe((await read(".bun-version")).trim());
    }
  );

  test("no workflow pins a Bun version of its own", async () => {
    const files = [...new Bun.Glob(".github/**/*.yml").scanSync({ cwd: ROOT, dot: true })];
    expect(files.length).toBeGreaterThan(0);
    const pinned = await Promise.all(
      files.map(async (file) => (/^\s*bun-version:/m.test(await read(file)) ? [file] : []))
    );
    expect(pinned.flat()).toEqual([]);
  });

  test("the iOS workflow uses the oldest EAS CLI that eas.json accepts", async () => {
    const workflow = await read(".github/workflows/build-ios.yml");
    const version = workflow.match(/eas-version: (\S+)/)?.[1];
    expect(easJson.cli.version).toBe(`>= ${version}`);
  });
});
