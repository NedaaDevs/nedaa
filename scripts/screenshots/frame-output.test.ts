import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SCREENSHOT_THEMES } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { PLATFORM } from "./devices.ts";
import {
  frameName,
  frameOutDir,
  frameShotIds,
  missingRaws,
  shotFrameJobs,
  writeFrames,
} from "./frame-output.ts";
import { SHOTS, parseShots } from "./shots.ts";

const [LIGHT, DARK] = SCREENSHOT_THEMES;
const IOS = PLATFORM.IOS;
const { EN, AR } = AppLocale;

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

const JOB = { screen: "prayer-times", platform: IOS, locale: EN, theme: LIGHT };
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

describe("frameShotIds", () => {
  test("is undefined when --only is not given", () => {
    expect(frameShotIds(undefined)).toBeUndefined();
  });

  test("splits the named ids", () => {
    expect(frameShotIds("website-alarm-math, website-prayer-times")).toEqual([
      "website-alarm-math",
      "website-prayer-times",
    ]);
  });

  test.each(["", ",", " , "])("refuses %p, which names nothing", (flag) => {
    expect(() => frameShotIds(flag)).toThrow("--only names nothing");
  });
});

describe("missingRaws", () => {
  test("lists every missing raw, not only the first", () => {
    const jobs = ["/raws/a.png", "/raws/b.png", "/raws/c.png"].map((raw) => ({
      raw,
      name: path.basename(raw),
    }));
    const onDisk = new Set(["/raws/b.png"]);

    expect(missingRaws(jobs, (raw) => onDisk.has(raw))).toEqual(["/raws/a.png", "/raws/c.png"]);
  });
});

describe("writeFrames", () => {
  test("writes every frame into the named folder", async () => {
    const out = path.join(workDir(), "marketing", "frames");
    const jobs = [
      { raw: "/raws/a.png", name: frameName(JOB) },
      { raw: "/raws/b.png", name: frameName({ ...JOB, theme: DARK }) },
    ];

    const written = await writeFrames(jobs, out, render);

    expect(readdirSync(out).sort()).toEqual([
      `frame-prayer-times-${IOS}-${EN}-${DARK}.png`,
      `frame-prayer-times-${IOS}-${EN}-${LIGHT}.png`,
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

  test("refuses two frames with one name, before writing any", async () => {
    const out = path.join(workDir(), "frames");
    const jobs = [
      { raw: "/raws/iphone-6.9/a.png", name: frameName(JOB) },
      { raw: "/raws/iphone-6.5/a.png", name: frameName(JOB) },
    ];

    await expect(writeFrames(jobs, out, render)).rejects.toThrow(
      `Two frames would be ${frameName(JOB)}`
    );
    expect(existsSync(out)).toBe(false);
  });
});

describe("shotFrameJobs", () => {
  const ALL = parseShots(SHOTS);
  const WHERE = { platform: IOS, devices: ["iphone-6.9"], locales: [EN, AR] };
  const SHOT = "website-prayer-times";

  test("frames a shot's own raws, in each locale and theme", () => {
    const jobs = shotFrameJobs(ALL, [SHOT], { ...WHERE, themes: [LIGHT] }, "/raw");

    expect(jobs).toEqual(
      [EN, AR].map((locale) => ({
        raw: path.join("/raw", IOS, locale, LIGHT, "iphone-6.9", `${SHOT}.png`),
        name: `frame-${SHOT}-${IOS}-${locale}-${LIGHT}.png`,
      }))
    );
  });

  test("keeps a pinned shot in its own theme", () => {
    const pinned = parseShots([{ id: "dark-only", screen: "qibla", seed: "s", theme: DARK }]);
    const jobs = shotFrameJobs(pinned, ["dark-only"], { ...WHERE, themes: [LIGHT] }, "/raw");

    expect(jobs.map((job) => job.name)).toEqual([
      `frame-dark-only-${IOS}-${EN}-${DARK}.png`,
      `frame-dark-only-${IOS}-${AR}-${DARK}.png`,
    ]);
  });

  test("refuses an id no shot has", () => {
    expect(() =>
      shotFrameJobs(ALL, ["website-nothing"], { ...WHERE, themes: [LIGHT] }, "/raw")
    ).toThrow("Unknown shot: website-nothing");
  });

  test("refuses a film", () => {
    expect(() =>
      shotFrameJobs(ALL, ["prayer-countdown"], { ...WHERE, themes: [LIGHT] }, "/raw")
    ).toThrow("film");
  });
});
