import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APP_SCHEME } from "@/constants/App";
import { AppLocale } from "@/enums/app";
import type { CaptureDriver, CaptureRequest } from "./capture/driver.ts";
import { createSystemAndroidDriver } from "./capture/android.ts";
import { createIosDriver } from "./capture/ios.ts";
import { captureRequest, shotRequest } from "./capture/request.ts";
import { restoreOnExit } from "./capture/exit.ts";
import { ISLAND_DRAWN, captureWithoutIsland, islandDrawn, type Island } from "./capture/island.ts";
import { SHOTS, isFilm, parseShots, shotFile, shotsByTheme, type Shot } from "./shots.ts";
import { ALL, LIST_COMMAND, parseArgs, pickList, pickOne, pickSeconds, splitList } from "./cli.ts";
import {
  DEFAULT_DEVICE,
  PLATFORM,
  PLATFORMS,
  devicesFor,
  resolveDevice,
  type Canvas,
  type Device,
  type Platform,
  type Resolved,
  type Target,
} from "./devices.ts";
import { renderFeatureGraphic } from "./feature-graphic.ts";
import {
  CAPTION_LOCALES,
  LOCALES,
  STORE_LOCALE_FOLDER,
  THEMES,
  hasCaptions,
  splitByCaptions,
  textDirection,
  type CaptionLocale,
  type Locale,
  type Theme,
} from "./locales.ts";
import { captureInto } from "./maestro-output.ts";
import { closeBrowser, renderFrame, renderVariant } from "./render-variant.ts";
import {
  SCREENS,
  SCREEN_KEYS,
  SCREEN_STATE,
  fileStem,
  planFor,
  rawFile,
  rawMatrix,
  readyCells,
  seedFor,
  type PlanCell,
  type RawJob,
  type ScreenEntry,
  type ScreenKey,
  type Skipped,
} from "./screenshot-plan.ts";
import {
  frameName,
  frameOutDir,
  frameShotIds,
  missingRaws,
  shotFrameJobs,
  writeFrames,
} from "./frame-output.ts";
import { sweepStale } from "./store-output.ts";
import { findTargets, startTarget } from "./targets.ts";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, "..", "..");
const RAW_DIR = path.join(PROJECT_ROOT, "tmp", "screenshots-raw");
const APP_STORE_DIR = path.join(PROJECT_ROOT, "fastlane", "screenshots", "ios");
const PLAY_DIR = path.join(PROJECT_ROOT, "fastlane", "metadata", "android");
// The site is a sibling repo (Astro), not a directory inside the app. The frame
// step writes here unless --out names another folder.
const WEBSITE_DIR = path.join(PROJECT_ROOT, "..", "website", "src", "assets", "screenshots");

const COMMAND = {
  LIST: LIST_COMMAND,
  RAW: "raw",
  COMPOSE: "compose",
  FRAME: "frame",
  FEATURE_GRAPHIC: "feature-graphic",
  SHOTS: "shots",
} as const;
type Command = (typeof COMMAND)[keyof typeof COMMAND];

const FLOWS: Record<Platform, { boot: string; shot: string }> = {
  [PLATFORM.IOS]: { boot: "boot.yaml", shot: "shot.yaml" },
  [PLATFORM.ANDROID]: { boot: "boot.android.yaml", shot: "shot.android.yaml" },
};

// An id no screen renders, for a screen with no loading state to wait out.
const NO_LOADING_ID = "shot-loading-none";
// The screen the feature graphic shows inside its device.
const FEATURE_SCREEN: ScreenKey = "prayer-times";

const LIGHT: Theme = "light";

// How a capture reaches the device: the platform's own tools, or Maestro.
const DRIVER = { NATIVE: "native", MAESTRO: "maestro" } as const;
type DriverName = (typeof DRIVER)[keyof typeof DRIVER];
const DRIVER_NAMES = Object.values(DRIVER);

type DriverOptions = { devServer?: string; display?: string };

// Each platform's native driver; one without a driver uses Maestro.
const NATIVE_DRIVERS: Partial<Record<Platform, (opts: DriverOptions) => CaptureDriver>> = {
  [PLATFORM.IOS]: (opts) => createIosDriver(undefined, opts),
  [PLATFORM.ANDROID]: (opts) => createSystemAndroidDriver(opts),
};

// How long a capture waits for the ready signal unless --ready-timeout says.
const READY_TIMEOUT_MS = 120_000;

/** What a command acts on, read from its flags. */
type Selection = {
  platform: Platform;
  devices: string[];
  locales: Locale[];
  themes: Theme[];
  screens: ScreenKey[];
  // --screens named a subset; compose then leaves other images alone.
  screensNamed: boolean;
  on: string | undefined;
  force: boolean;
  driver: DriverName;
  // A development build's Metro URL; a release build leaves it out.
  devServer: string | undefined;
  // One screen of a simulator with two, such as LCD-1.
  display: string | undefined;
  readyTimeoutMs: number;
};

const logSkipped = (tag: string, skipped: readonly Skipped[]) => {
  for (const { label, why } of skipped) console.log(`[${tag}] skip ${label}: ${why}`);
};

// Runs a noisy command quietly and shows its output only if it fails.
const shQuiet = (cmd: string, args: string[]) => {
  try {
    execFileSync(cmd, args, { stdio: "pipe" });
  } catch (e) {
    const err = e as { stdout?: Buffer; stderr?: Buffer };
    if (err.stdout) process.stdout.write(err.stdout);
    if (err.stderr) process.stderr.write(err.stderr);
    throw e;
  }
};

const rawPath = (job: RawJob, platform: Platform, device: string) =>
  path.join(RAW_DIR, rawFile({ ...job, platform, device }));

const relative = (file: string) => path.relative(PROJECT_ROOT, file);

// ── Device I/O ──────────────────────────────────────────────────────────────

// iOS draws the real clock, battery and signal; pin them so every capture
// matches. Cleared on exit, including a failed run or Ctrl-C.
const pinStatusBar = (udid: string) => {
  shQuiet("xcrun", [
    "simctl",
    "status_bar",
    udid,
    "override",
    "--time",
    "9:41",
    "--batteryState",
    "discharging",
    "--batteryLevel",
    "100",
    "--wifiBars",
    "3",
    "--cellularMode",
    "active",
    "--cellularBars",
    "4",
  ]);
  return restoreOnExit(async () => {
    try {
      execFileSync("xcrun", ["simctl", "status_bar", udid, "clear"], { stdio: "ignore" });
    } catch {
      console.warn(`[status-bar] could not clear the override on ${udid}`);
    }
  });
};

// Launches the app through Maestro; returns what undoes the status-bar pin.
const bootApp = (target: Target) => {
  const unpin = target.platform === PLATFORM.IOS ? pinStatusBar(target.serial) : undefined;
  console.log(`[boot] launching the app once on ${target.name}`);
  const flow = path.join(SCRIPT_DIR, "flows", FLOWS[target.platform].boot);
  shQuiet("maestro", ["--device", target.serial, "test", flow]);
  return unpin;
};

const captureRaw = (job: RawJob, target: Target, out: string) => {
  const { screen, locale, theme } = job;
  const entry: ScreenEntry = SCREENS[screen];
  const ready = entry.state === SCREEN_STATE.READY ? entry : undefined;
  const readyId = `shot-ready-${screen}-${locale}`;
  const url = `${APP_SCHEME}://screenshot/${screen}?locale=${locale}&seed=${seedFor(screen)}&theme=${theme}`;
  const env = {
    SCREENSHOT_URL: url,
    READY_ID: readyId,
    CONTENT_ID: ready?.content ?? readyId,
    LOADING_ID: ready?.loading ?? NO_LOADING_ID,
  };
  const flow = path.join(SCRIPT_DIR, "flows", FLOWS[target.platform].shot);
  captureInto(out, (scratch, stem) =>
    shQuiet("maestro", [
      "--device",
      target.serial,
      "test",
      "--test-output-dir",
      scratch,
      ...Object.entries({ ...env, OUT_PATH: stem }).flatMap(([k, v]) => ["-e", `${k}=${v}`]),
      flow,
    ])
  );
};

// Captures one job through a native driver. The earlier file stays until
// the new one is written.
const captureNative = async (
  driver: CaptureDriver,
  request: CaptureRequest,
  target: Target,
  out: string,
  readyTimeoutMs: number,
  check: Readonly<{ label: string; island?: Island }>
) => {
  const deadline = Date.now() + readyTimeoutMs;
  await driver.open(target, request);
  await driver.waitUntilReady(target, request, readyTimeoutMs);
  mkdirSync(path.dirname(out), { recursive: true });
  const fresh = `${out}.new.png`;
  try {
    const tries = await captureWithoutIsland({
      ...check,
      deadline,
      now: Date.now,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      capture: () => driver.screenshot(target, fresh),
      drawn: (island) => islandDrawn(readFileSync(fresh), island),
    });
    if (tries > 1) console.log(`[capture] ${check.label}: ${ISLAND_DRAWN}; clean on try ${tries}`);
    renameSync(fresh, out);
  } finally {
    rmSync(fresh, { force: true });
  }
};

// Restores the device once the run ends, Ctrl-C included.
const restoreDevice = (driver: CaptureDriver, target: Target) =>
  restoreOnExit(() =>
    driver.restore(target).catch(() => {
      console.warn(`[restore] could not reset ${target.name}`);
    })
  );

// ── raw ─────────────────────────────────────────────────────────────────────

const resolveAll = (sel: Selection): Resolved[] => {
  if (sel.on !== undefined && sel.devices.length > 1) {
    throw new Error("--on fills one device; name a single --devices with it");
  }
  const targets = findTargets(sel.platform);
  const registry = devicesFor(sel.platform);
  return sel.devices.map((query) => resolveDevice({ query, on: sel.on, targets, registry }));
};

// Captures every ready screen asked, per locale, theme and device; one on disk
// stays unless --force. No native driver, or --driver=maestro, uses Maestro.
const runRaw = async (sel: Selection) => {
  const { jobs, skipped } = rawMatrix({
    locales: sel.locales,
    themes: sel.themes,
    only: sel.screens,
  });
  logSkipped(COMMAND.RAW, skipped);
  const makeNative = sel.driver === DRIVER.NATIVE ? NATIVE_DRIVERS[sel.platform] : undefined;
  if (sel.driver === DRIVER.NATIVE && makeNative === undefined) {
    console.log(`[raw] no native driver for ${sel.platform} yet; capturing through Maestro`);
  }
  const failures: string[] = [];
  const started = Date.now();
  let captured = 0;
  for (const device of resolveAll(sel)) {
    const pending = jobs.filter(
      (job) => sel.force || !existsSync(rawPath(job, sel.platform, device.id))
    );
    const kept = jobs.length - pending.length;
    if (kept > 0) console.log(`[raw] ${device.id}: ${kept} already on disk (--force redoes them)`);
    if (pending.length === 0) continue;

    const target = startTarget(device.target);
    console.log(`[raw] ${device.id} on ${target.name}: ${pending.length} to capture`);
    const native = makeNative?.({ devServer: sel.devServer, display: sel.display });
    const finish = native ? restoreDevice(native, target) : undefined;
    let unpin: (() => Promise<void>) | undefined;
    let maestroBooted = false;
    let look = "";
    try {
      for (const [i, job] of pending.entries()) {
        const label = `${device.id}/${job.screen}/${job.locale}/${job.theme}`;
        const out = rawPath(job, sel.platform, device.id);
        const t0 = Date.now();
        try {
          if (native) {
            const next = `${job.locale}/${job.theme}`;
            if (next !== look) await native.prepare(target, job);
            look = next;
            await captureNative(native, captureRequest(job), target, out, sel.readyTimeoutMs, {
              label,
              island: device.island,
            });
          } else {
            if (!maestroBooted) unpin = bootApp(target);
            maestroBooted = true;
            captureRaw(job, target, out);
          }
          captured += 1;
          const secs = ((Date.now() - t0) / 1000).toFixed(1);
          console.log(`[${i + 1}/${pending.length}] ${label} ✓ ${secs}s → ${relative(out)}`);
        } catch (e) {
          console.error(`[${i + 1}/${pending.length}] ${label} ✗`, e);
          failures.push(label);
        }
      }
    } finally {
      await finish?.();
      await unpin?.();
    }
  }
  if (captured > 0) {
    const total = (Date.now() - started) / 1000;
    console.log(`[raw] ${captured} captured in ${total.toFixed(1)}s`);
  }
  if (failures.length > 0) {
    throw new Error(`${failures.length} capture(s) failed: ${failures.join(", ")}`);
  }
};

// ── shots ───────────────────────────────────────────────────────────────────

// How long a film may overrun its length before the run gives up on it.
const FILM_SLACK_MS = 20_000;

// Records a film from before the launch, so the opening is never missed,
// then cuts it to start at the ready signal, where the app begins its steps.
export const captureFilm = async (opts: {
  driver: CaptureDriver;
  shot: Shot;
  request: CaptureRequest;
  target: Target;
  out: string;
  readyTimeoutMs?: number;
}) => {
  const { driver, shot, request, target, out, readyTimeoutMs = READY_TIMEOUT_MS } = opts;
  if (driver.startRecording === undefined || driver.waitUntilStepsDone === undefined) {
    throw new Error(
      `the ${target.platform} driver cannot record: ${shot.id} is a film; take stills only with it`
    );
  }
  mkdirSync(path.dirname(out), { recursive: true });
  const fresh = `${out}.new.mp4`;
  const recording = await driver.startRecording(target, fresh);
  const startedAt = Date.now();
  let headMs: number | null = null;
  let kept = false;
  try {
    try {
      await driver.open(target, request);
      await driver.waitUntilReady(target, request, readyTimeoutMs);
      headMs = Date.now() - startedAt;
      await driver.waitUntilStepsDone(target, request, (shot.durationMs ?? 0) + FILM_SLACK_MS);
    } catch (error) {
      // A failed film ends its recording; the step's error is the one thrown.
      await recording.stop({ headMs: headMs ?? 0 }).catch(() => {});
      throw error;
    }
    await recording.stop({ headMs });
    renameSync(fresh, out);
    kept = true;
  } finally {
    // A film that did not finish keeps no file, partial or whole.
    if (!kept) rmSync(fresh, { force: true });
  }
};

/**
 * The shots a driver takes. One that cannot record skips the films of an
 * every-shot run, and refuses a film asked for by id or a run left empty.
 */
export const shotsForDriver = (
  shots: readonly Shot[],
  driver: CaptureDriver,
  asked?: readonly string[]
) => {
  const records = driver.startRecording !== undefined && driver.waitUntilStepsDone !== undefined;
  const taken = records ? shots : shots.filter((shot) => !isFilm(shot));
  const skipped = records ? [] : shots.filter(isFilm).map((shot) => shot.id);
  const refused = skipped.filter((id) => asked?.includes(id));
  if (refused.length > 0) {
    throw new Error(`this driver cannot record ${refused.join(", ")}; ask for stills only`);
  }
  if (taken.length === 0) throw new Error("no shot is left for this driver");
  return { taken, skipped };
};

// Takes each shot asked, still or film, in each locale and theme, on each
// device, through the native driver. A pinned shot runs in its own theme only.
const runShots = async (sel: Selection, only: readonly string[] | undefined) => {
  const all = parseShots(SHOTS);
  const unknown = (only ?? []).filter((id) => !all.some((shot) => shot.id === id));
  if (unknown.length > 0) throw new Error(`Unknown shot: ${unknown.join(", ")}`);
  const shots = only === undefined ? all : all.filter((shot) => only.includes(shot.id));
  const makeNative = NATIVE_DRIVERS[sel.platform];
  if (makeNative === undefined) throw new Error(`no native driver for ${sel.platform} yet`);
  const failures: string[] = [];
  for (const device of resolveAll(sel)) {
    const driver = makeNative({ devServer: sel.devServer, display: sel.display });
    // Checked before the device starts, so a refused run boots nothing.
    const { taken: shotsHere, skipped } = shotsForDriver(shots, driver, only);
    if (skipped.length > 0) {
      console.log(`[shots] ${device.id}: this driver cannot record; skipped ${skipped.join(", ")}`);
    }
    const target = startTarget(device.target);
    const finish = restoreDevice(driver, target);
    try {
      for (const locale of sel.locales) {
        for (const { theme, shots: taken } of shotsByTheme(shotsHere, sel.themes)) {
          await driver.prepare(target, { locale, theme });
          for (const shot of taken) {
            const where = { platform: sel.platform, locale, theme, device: device.id };
            const out = path.join(RAW_DIR, shotFile(shot, where));
            const label = `${device.id}/${locale}/${theme}/${shot.id}`;
            if (!sel.force && existsSync(out)) {
              console.log(`[shots] ${label} kept (--force redoes it)`);
              continue;
            }
            const request = shotRequest(shot, { locale, theme });
            const t0 = Date.now();
            try {
              if (isFilm(shot))
                await captureFilm({
                  driver,
                  shot,
                  request,
                  target,
                  out,
                  readyTimeoutMs: sel.readyTimeoutMs,
                });
              else
                await captureNative(driver, request, target, out, sel.readyTimeoutMs, {
                  label,
                  island: device.island,
                });
              const secs = ((Date.now() - t0) / 1000).toFixed(1);
              console.log(`[shots] ${label} ✓ ${secs}s → ${relative(out)}`);
            } catch (e) {
              console.error(`[shots] ${label} ✗`, e);
              failures.push(label);
            }
          }
        }
      }
    } finally {
      await finish();
    }
  }
  if (failures.length > 0) {
    throw new Error(`${failures.length} shot(s) failed: ${failures.join(", ")}`);
  }
};

// ── compose ─────────────────────────────────────────────────────────────────

const storeFile = (opts: {
  platform: Platform;
  device: Device;
  locale: CaptionLocale;
  stem: string;
}): string => {
  const folder = STORE_LOCALE_FOLDER[opts.platform][opts.locale];
  if (opts.platform === PLATFORM.IOS) {
    // deliver reads each locale folder flat and sorts images into device slots
    // by size alone, so each device needs its own file name.
    return path.join(APP_STORE_DIR, folder, `${opts.stem}-${opts.device.id}.png`);
  }
  const playFolder = opts.device.store?.playFolder;
  if (!playFolder) throw new Error(`${opts.device.id} names no Google Play image folder`);
  return path.join(PLAY_DIR, folder, "images", playFolder, `${opts.stem}.png`);
};

const storeDevice = (platform: Platform, id: string): Device & { store: Canvas } => {
  const device = devicesFor(platform).find((d) => d.id === id);
  const withStore = devicesFor(platform).filter((d) => d.store);
  if (!device?.store) {
    throw new Error(
      `${id} has no store size to compose for. Valid: ${withStore.map((d) => d.id).join(", ")}`
    );
  }
  return { ...device, store: { ...device.store, platform } };
};

/** The raws a store cell is drawn from. */
const rawsFor = (cell: PlanCell, locale: CaptionLocale): RawJob[] => {
  const theme = cell.theme ?? LIGHT;
  if (cell.variant === "honest") return [];
  if (cell.variant === "athkar") {
    return CAPTION_LOCALES.map((l) => ({ screen: cell.screen, locale: l, theme }));
  }
  return [{ screen: cell.screen, locale, theme }];
};

// Draws the store images from raws on disk: captions, mockup and layout. Runs
// only for locales with caption copy and says which it leaves out.
const runCompose = async (sel: Selection) => {
  const { captioned, uncaptioned } = splitByCaptions(sel.locales);
  for (const locale of uncaptioned) {
    console.log(`[compose] skip ${locale}: no caption copy; its raw captures stay as they are`);
  }
  const plan = readyCells(planFor(sel.platform));
  logSkipped(COMMAND.COMPOSE, plan.skipped);
  const cells = plan.cells.filter((cell) => sel.screens.includes(cell.screen));
  const work = cells.flatMap((cell) => captioned.map((locale) => ({ cell, locale })));
  if (work.length === 0) {
    console.log("[compose] nothing to compose");
    return;
  }

  for (const id of sel.devices) {
    const device = storeDevice(sel.platform, id);
    const raw = (job: RawJob) => rawPath(job, sel.platform, device.id);
    const missing = [
      ...new Set(work.flatMap(({ cell, locale }) => rawsFor(cell, locale)).map(raw)),
    ].filter((file) => !existsSync(file));
    if (missing.length > 0) {
      throw new Error(
        `${missing.length} raw capture(s) missing for ${device.id}, first ${relative(missing[0])}. ` +
          `Capture them: bun run.ts raw --platform=${sel.platform} --devices=${device.id} ` +
          `--locales=${captioned.join(",")} --screens=${[...new Set(cells.map((c) => c.screen))].join(",")}`
      );
    }

    const files = work.map(({ cell, locale }) =>
      storeFile({ platform: sel.platform, device, locale, stem: fileStem(cell) })
    );
    if (!sel.screensNamed) sweepStoreFolders(sel.platform, device, files);

    for (const [i, { cell, locale }] of work.entries()) {
      const raws = rawsFor(cell, locale).map((job) => readFileSync(raw(job)));
      const buf = await renderVariant({
        rawPng: raws[0],
        rawPngs:
          cell.variant === "athkar"
            ? (Object.fromEntries(CAPTION_LOCALES.map((l, n) => [l, raws[n]])) as Record<
                CaptionLocale,
                Buffer
              >)
            : undefined,
        screen: cell.screen,
        device: device.store,
        locale,
        variant: cell.variant,
        theme: cell.theme,
      });
      mkdirSync(path.dirname(files[i]), { recursive: true });
      writeFileSync(files[i], buf);
      console.log(
        `[${i + 1}/${work.length}] ${device.id}/${locale}/${fileStem(cell)} → ${relative(files[i])}`
      );
    }
  }
};

// Removes the device's numbered images the plan does not write, so a held or
// renumbered screen does not ship.
const sweepStoreFolders = (platform: Platform, device: Device, files: readonly string[]) => {
  const suffix = platform === PLATFORM.IOS ? `-${device.id}` : "";
  for (const dir of new Set(files.map((file) => path.dirname(file)))) {
    const keep = files.filter((file) => path.dirname(file) === dir).map((f) => path.basename(f));
    for (const file of sweepStale(dir, { suffix, keep })) {
      console.log(`[sweep] removed ${relative(file)}`);
    }
  }
};

// ── frame and feature graphic ───────────────────────────────────────────────

// The frames of the selected screens, from the raw command's captures.
const screenFrameJobs = (sel: Selection) =>
  sel.devices.flatMap((id) =>
    sel.screens.flatMap((screen) =>
      sel.locales.flatMap((locale) =>
        sel.themes.map((theme) => ({
          raw: rawPath({ screen, locale, theme }, sel.platform, id),
          name: frameName({ screen, platform: sel.platform, locale, theme }),
        }))
      )
    )
  );

// A framed device for the website, from a raw on disk, in any locale: the
// screens' raws, or the named stills from the shots command.
const runFrame = async (sel: Selection, outDir: string, only: readonly string[] | undefined) => {
  const jobs = only ? shotFrameJobs(parseShots(SHOTS), only, sel, RAW_DIR) : screenFrameJobs(sel);
  const missing = missingRaws(jobs);
  if (missing.length > 0) {
    const capture = only ? "shots --only" : "raw";
    const list = missing.map((raw) => `  ${relative(raw)}`).join("\n");
    throw new Error(`Missing ${missing.length} raw(s); capture with ${capture} first:\n${list}`);
  }
  const render = (raw: string) => renderFrame(readFileSync(raw), sel.platform);
  for (const out of await writeFrames(jobs, outDir, render)) console.log(`[frame] → ${out}`);
};

// Google Play's 1024x500 banner. Its inset device shows a light prayer-times
// raw when one is on disk, Android's first, else the banner alone.
const runFeatureGraphic = async (sel: Selection) => {
  const { captioned, uncaptioned } = splitByCaptions(sel.locales);
  for (const locale of uncaptioned)
    console.log(`[feature-graphic] skip ${locale}: no caption copy`);
  for (const locale of captioned) {
    const job = { screen: FEATURE_SCREEN, locale, theme: LIGHT };
    const inset = [
      rawPath(job, PLATFORM.ANDROID, DEFAULT_DEVICE[PLATFORM.ANDROID]),
      rawPath(job, PLATFORM.IOS, DEFAULT_DEVICE[PLATFORM.IOS]),
    ].find((file) => existsSync(file));
    if (!inset)
      console.log(`[feature-graphic] no ${FEATURE_SCREEN} raw for ${locale}; banner only`);
    const buf = await renderFeatureGraphic({
      locale,
      rawPng: inset ? readFileSync(inset) : undefined,
    });
    const out = path.join(
      PLAY_DIR,
      STORE_LOCALE_FOLDER[PLATFORM.ANDROID][locale],
      "images",
      "featureGraphic.png"
    );
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, buf);
    console.log(`[feature-graphic] ${locale} → ${relative(out)}`);
  }
};

// ── list ────────────────────────────────────────────────────────────────────

const runList = () => {
  console.log(`Platforms: ${PLATFORMS.join(", ")}\n`);
  for (const platform of PLATFORMS) {
    const targets = findTargets(platform);
    console.log(`Devices, ${platform} (default ${DEFAULT_DEVICE[platform]}):`);
    for (const device of devicesFor(platform)) {
      const size = device.store ? `${device.store.width}x${device.store.height}` : "native size";
      const found = targets.filter((t) => device.model.test(t.model));
      const here = found.map((t) => `${t.name}${t.running ? " (running)" : ""}`).join(", ");
      console.log(`  ${device.id.padEnd(18)} ${size.padEnd(11)} here: ${here || "none"}`);
    }
    const names = targets.map((t) => `${t.name}${t.running ? " (running)" : ""}`);
    console.log(`  On this machine: ${names.join(", ") || "none"}\n`);
  }
  console.log("Locales:");
  for (const locale of LOCALES) {
    const store = hasCaptions(locale) ? "captions" : "raw only";
    console.log(`  ${locale}  ${textDirection(locale)}  ${store}`);
  }
  console.log(`\nThemes: ${THEMES.join(", ")}\n\nScreens:`);
  for (const key of SCREEN_KEYS) {
    const entry: ScreenEntry = SCREENS[key];
    const state =
      entry.state === SCREEN_STATE.NOT_READY
        ? `not ready: ${entry.why}`
        : entry.seed === null
          ? "drawn as text"
          : `seed ${entry.seed}`;
    console.log(`  ${key.padEnd(20)} ${state}`);
  }
};

// ── flags ───────────────────────────────────────────────────────────────────

const USAGE = `Usage: bun run.ts <command> [flags]

Commands:
  --list            what exists: platforms, devices, locales, themes, screens
  raw               capture screens in the app, no captions
  compose           draw the store images from raws (locales with caption copy)
  frame             a framed device for the website, from raws
  feature-graphic   Google Play's 1024x500 banner
  shots             the stills and films in shots.ts, through the native driver;
                    a driver that cannot record (Android) skips the films

Flags (each list takes a comma list or "all"):
  --platform=ios|android         default ios
  --devices=<id|name|serial>     registry id, or any simulator or emulator by name
  --locales=<list>               raw: every app locale; compose: caption locales
  --themes=<list>                default light and dark
  --screens=<list>               default every ready screen
  --on=<name|serial>             the simulator or emulator one registry device runs on
  --force                        recapture raws already on disk
  --driver=native|maestro        raw: the platform's own tools (default) or Maestro
  --dev-server=<url>             raw: a development build's Metro, e.g. http://localhost:8081
  --display=<name>               raw: one screen of a two-screen simulator (LCD, LCD-1)
  --ready-timeout=<seconds>      how long each capture waits for the app (default ${READY_TIMEOUT_MS / 1000})
  --only=<ids>                   shots: the shot ids to take (default every shot);
                                 frame: frame those stills, in place of --screens
  --out=<absolute folder>        frame: where the frames go (default ${path.relative(PROJECT_ROOT, WEBSITE_DIR)})`;

const DEFAULT_LOCALES: Record<Command, readonly Locale[]> = {
  [COMMAND.LIST]: LOCALES,
  [COMMAND.RAW]: LOCALES,
  [COMMAND.COMPOSE]: CAPTION_LOCALES,
  [COMMAND.FRAME]: CAPTION_LOCALES,
  [COMMAND.FEATURE_GRAPHIC]: CAPTION_LOCALES,
  [COMMAND.SHOTS]: [AppLocale.EN],
};

const readSelection = (command: Command, flags: Record<string, string>): Selection => {
  const platform = pickOne("platform", flags.platform, PLATFORMS, PLATFORM.IOS);
  const devices =
    flags.devices === undefined
      ? [DEFAULT_DEVICE[platform]]
      : flags.devices.trim() === ALL
        ? devicesFor(platform).map((device) => device.id)
        : splitList(flags.devices);
  return {
    platform,
    devices,
    locales: pickList("locales", flags.locales, LOCALES, DEFAULT_LOCALES[command]),
    themes: pickList("themes", flags.themes, THEMES, THEMES),
    screens: pickList("screens", flags.screens, SCREEN_KEYS, SCREEN_KEYS),
    screensNamed: flags.screens !== undefined && flags.screens.trim() !== ALL,
    on: flags.on,
    force: flags.force === "true",
    driver: pickOne("driver", flags.driver, DRIVER_NAMES, DRIVER.NATIVE),
    devServer: flags["dev-server"],
    display: flags.display,
    readyTimeoutMs: pickSeconds("ready-timeout", flags["ready-timeout"], READY_TIMEOUT_MS),
  };
};

const KNOWN_FLAGS = [
  "platform",
  "devices",
  "locales",
  "themes",
  "screens",
  "on",
  "force",
  "driver",
  "dev-server",
  "display",
  "ready-timeout",
  "only",
  "out",
];

const main = async () => {
  const { command, flags } = parseArgs(process.argv.slice(2));
  const commands = Object.values(COMMAND);
  const isCommand = (value: string | undefined): value is Command =>
    commands.some((c) => c === value);
  if (!isCommand(command)) {
    console.log(USAGE);
    process.exit(command === undefined ? 0 : 2);
  }
  const unknown = Object.keys(flags).filter((flag) => !KNOWN_FLAGS.includes(flag));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown flag: --${unknown.join(", --")}. Valid: --${KNOWN_FLAGS.join(", --")}`
    );
  }
  if (command === COMMAND.FRAME && flags.only !== undefined && flags.screens !== undefined) {
    throw new Error("frame takes --only or --screens, not both");
  }
  if (flags.out !== undefined && command !== COMMAND.FRAME) {
    throw new Error(`--out applies to the ${COMMAND.FRAME} command only`);
  }
  const sel = readSelection(command, flags);
  try {
    if (command === COMMAND.LIST) runList();
    else if (command === COMMAND.RAW) await runRaw(sel);
    else if (command === COMMAND.COMPOSE) await runCompose(sel);
    else if (command === COMMAND.FRAME) {
      const only = frameShotIds(flags.only);
      await runFrame(sel, frameOutDir(flags.out, WEBSITE_DIR), only);
    } else if (command === COMMAND.SHOTS) {
      await runShots(sel, flags.only === undefined ? undefined : splitList(flags.only));
    } else await runFeatureGraphic(sel);
  } finally {
    await closeBrowser();
  }
};

if (import.meta.main) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
