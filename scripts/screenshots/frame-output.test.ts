import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { frameName, frameOutDir, shotFrameJobs, writeFrames } from "./frame-output.ts";
import { SHOTS, parseShots } from "./shots.ts";

const tmpDirs: string[] = [];
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// A parent folder with a sibling the frame step must not touch.
const workDir = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "frame-output-"));
  tmpDirs.push(dir);
  mkdirSync(path.join(dir, "website"));
  return dir;
};

const JOB = { screen: "prayer-times", platform: "ios", locale: "en", theme: "light" };
const render = async (raw: string) => Buffer.from(`framed ${raw}`);

describe("frameOutDir", () => {
  test("keeps the default when no folder is named", () => {
    expect(frameOutDir(undefined, "/default/frames")).toBe("/default/frames");
  });

  test("takes an absolute folder", () => {
    expect(frameOutDir("/Users/m/frames/", "/default/frames")).toBe("/Users/m/frames");
  });

  test.each(["frames", "./frames", "", "  "])("refuses %p", (flag) => {
    expect(() => frameOutDir(flag, "/default/frames")).toThrow("--out");
  });
});

describe("writeFrames", () => {
  test("writes every frame into the named folder", async () => {
    const out = path.join(workDir(), "marketing", "frames");
    const jobs = [
      { raw: "/raws/a.png", name: frameName(JOB) },
      { raw: "/raws/b.png", name: frameName({ ...JOB, theme: "dark" }) },
    ];

    const written = await writeFrames(jobs, out, render);

    expect(readdirSync(out).sort()).toEqual([
      "frame-prayer-times-ios-en-dark.png",
      "frame-prayer-times-ios-en-light.png",
    ]);
    expect(written).toEqual(jobs.map((job) => path.join(out, job.name)));
  });

  test("writes nothing outside the named folder", async () => {
    const parent = workDir();
    const out = path.join(parent, "frames");

    await writeFrames([{ raw: "/raws/a.png", name: frameName(JOB) }], out, render);

    expect(readdirSync(parent).sort()).toEqual(["frames", "website"]);
    expect(readdirSync(path.join(parent, "website"))).toEqual([]);
  });

  test("refuses a name that leaves the folder, before writing any", async () => {
    const parent = workDir();
    const out = path.join(parent, "frames");
    const jobs = [
      { raw: "/raws/a.png", name: frameName(JOB) },
      { raw: "/raws/b.png", name: "../website/frame.png" },
    ];

    await expect(writeFrames(jobs, out, render)).rejects.toThrow("leaves");
    expect(existsSync(out)).toBe(false);
    expect(readdirSync(path.join(parent, "website"))).toEqual([]);
  });
});

describe("shotFrameJobs", () => {
  const ALL = parseShots(SHOTS);
  const WHERE = { platform: "ios", devices: ["iphone-6.9"], locales: ["en", "ar"] };

  test("frames a shot's own raws, in each locale and theme", () => {
    const jobs = shotFrameJobs(
      ALL,
      ["website-prayer-times"],
      { ...WHERE, themes: ["light"] },
      "/raw"
    );

    expect(jobs).toEqual([
      {
        raw: "/raw/ios/en/light/iphone-6.9/website-prayer-times.png",
        name: "frame-website-prayer-times-ios-en-light.png",
      },
      {
        raw: "/raw/ios/ar/light/iphone-6.9/website-prayer-times.png",
        name: "frame-website-prayer-times-ios-ar-light.png",
      },
    ]);
  });

  test("keeps a pinned shot in its own theme", () => {
    const pinned = parseShots([{ id: "dark-only", screen: "qibla", seed: "s", theme: "dark" }]);
    const jobs = shotFrameJobs(pinned, ["dark-only"], { ...WHERE, themes: ["light"] }, "/raw");

    expect(jobs.map((job) => job.name)).toEqual([
      "frame-dark-only-ios-en-dark.png",
      "frame-dark-only-ios-ar-dark.png",
    ]);
  });

  test("refuses an id no shot has", () => {
    expect(() =>
      shotFrameJobs(ALL, ["website-nothing"], { ...WHERE, themes: ["light"] }, "/raw")
    ).toThrow("Unknown shot: website-nothing");
  });

  test("refuses a film", () => {
    expect(() =>
      shotFrameJobs(ALL, ["prayer-countdown"], { ...WHERE, themes: ["light"] }, "/raw")
    ).toThrow("film");
  });
});
