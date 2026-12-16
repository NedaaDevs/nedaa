import { ANDROID_PACKAGE_ID } from "@/constants/App";
import { execFile, type ExecFileOptions } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { E2E_ID, screenshotTokenReadyId } from "@/constants/E2E";
import { SCREENSHOT_STAGE } from "@/constants/Screenshot";
import type { Target } from "../devices.ts";
import type { Locale, Theme } from "../locales.ts";
import type { CaptureDriver, CaptureRequest } from "./driver.ts";
import {
  ADB,
  BUILD,
  DIALOG,
  NIGHT,
  adbTimeoutMs,
  devLaunchUrl,
  hasUnreadableReadyLine,
  readyLineOf,
  stepsFailedOf,
  hasReadyView,
  showsApp,
  systemDialog,
  parseAppLocales,
  parseBuildKind,
  parseDemoAllowed,
  parseLaunch,
  parseRouterMode,
  parseNightMode,
  pngSize,
  reverseTarget,
  type BuildKind,
  type NightMode,
} from "./android-adb.ts";
import type { ReadyLine } from "@/screenshot-mode/readyLine";
import { PINNED_CLOCK } from "@/screenshot-mode/statusClock";

// timeoutMs shortens a call's own limit, as when a wait has less time left.
export type AdbOptions = { timeoutMs?: number };

/** Runs `adb -s <serial> <args>`; rejects with adb's error text on failure. */
export type Adb = {
  run: (serial: string, args: readonly string[], options?: AdbOptions) => Promise<string>;
  bytes: (serial: string, args: readonly string[], options?: AdbOptions) => Promise<Buffer>;
};

type Deps = {
  adb: Adb;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  writeFile: (path: string, bytes: Buffer) => Promise<void>;
  // The Metro a development build loads its bundle from.
  devServer?: string;
  // Where the driver reports what it could not check; console.warn by default.
  warn?: (message: string) => void;
};

const NIGHT_FOR: Record<Theme, NightMode> = { light: NIGHT.NO, dark: NIGHT.YES };

// A development build logs its ready line: one cheap logcat read a poll.
// A release build polls the view tree for the token's marker and reads its
// log for the router's line; once the marker shows, for the ready line.
const POLL_MS = 500;
// The wait after the demo clock broadcast, for SystemUI to redraw it before
// the screencap: a fixed cost after the budget, which the broadcast keeps to.
const CLOCK_SETTLE_MS = 250;
// A release build's view can show ready before its ready line is read.
const VIEW_ONLY = "view-only";
// The log holds this token's ready line in a form it cannot read.
const UNREADABLE = "unreadable";
// A failed dump's warning keeps this many of its lines.
const ONE_LINE_PARTS = 3;
const DEMO_ON = "1";
// A cold bundle from Metro can take minutes on a loaded machine.
const BUNDLE_TIMEOUT_MS = 300_000;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** What the device had before the first prepare. */
type Saved = { night: NightMode; appLocales: string; demoAllowed: string | null };
const RESTORE_STEP = {
  DEMO: "demo",
  DEMO_ALLOWED: "demoAllowed",
  NIGHT: "night",
  LOCALES: "locales",
} as const;
type RestoreStep = (typeof RESTORE_STEP)[keyof typeof RESTORE_STEP];
const RESTORE_STEPS: readonly RestoreStep[] = Object.values(RESTORE_STEP);

// demoOn stays false until every demo command has run, so a failed prepare
// sets the status bar up again on the next. unrestored holds the steps a
// restore still owes; the state, and what was saved, stay until it is empty.
type DeviceState = {
  saved: Saved;
  demoOn: boolean;
  unrestored: Set<RestoreStep>;
  locale?: Locale;
  night?: NightMode;
};
// What open learned about the installed app, kept per device. A release
// build's screenshot mode is known only from its views: frameSeen once a
// dump shows the wrapper's frame, appSeen once one shows any app view.
type AppState = {
  build: BuildKind;
  loaded: boolean;
  frameSeen: boolean;
  appSeen: boolean;
  // What the screenshot router logged; undefined until its line shows.
  routerOn: boolean | undefined;
  // Why the build cannot take shots, once that is known.
  modeOff: string | undefined;
};

const NO_FLAG = "runs a release build made without EXPO_PUBLIC_SCREENSHOT_MODE=1";
const NO_FRAME = `${NO_FLAG}: its views never showed the screenshot frame`;
const LOGGED_OFF = `${NO_FLAG}: its screenshot router logged IS_SCREENSHOT_MODE=false`;

// The port is read from the text as written: URL gives "" for a port equal
// to its scheme's default, as in http://localhost:80.
const WRITTEN_PORT = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*:(\d+)(?:[/?#]|$)/i;

/** The port a dev-server URL spells out; adb reverse needs one written. */
export const writtenPort = (devServer: string): number => {
  const port = WRITTEN_PORT.exec(devServer)?.[1];
  if (port === undefined) {
    throw new Error(
      `--dev-server=${devServer} names no port: adb reverse needs Metro's, as in http://localhost:8081`
    );
  }
  const value = Number(port);
  if (value < 1 || value > 65535) {
    throw new Error(`--dev-server=${devServer} names port ${port}: adb reverse needs 1 to 65535`);
  }
  return value;
};

export const createAndroidDriver = ({
  adb,
  now,
  sleep,
  writeFile: write,
  devServer,
  warn = console.warn,
}: Deps): CaptureDriver => {
  const devices = new Map<string, DeviceState>();
  // Crash report sheet checks this run, and those with no view dump, by serial.
  const sheetChecks = new Map<string, { checks: number; failed: number }>();
  const apps = new Map<string, AppState>();
  // The device port of an adb reverse mapping this run made, by serial.
  const reversed = new Map<string, number>();

  const stateOf = (target: Target): DeviceState => {
    const state = devices.get(target.serial);
    if (!state) throw new Error(`${target.name} was not prepared for capture`);
    return state;
  };

  const save = async (serial: string): Promise<Saved> => ({
    night: parseNightMode(await adb.run(serial, ADB.getNight)),
    appLocales: parseAppLocales(await adb.run(serial, ADB.getAppLocales)),
    demoAllowed: parseDemoAllowed(await adb.run(serial, ADB.getDemoAllowed)),
  });

  const enterDemo = async (serial: string) => {
    await adb.run(serial, ADB.setDemoAllowed(DEMO_ON));
    for (const command of ADB.demoEnter) await adb.run(serial, command);
  };

  // Each read inside a wait passes the time that wait has left; OWN_LIMIT,
  // for a read outside any wait, keeps the call's own limit (adbTimeoutMs).
  const OWN_LIMIT: AdbOptions = {};
  const timeLeft = (deadline: number): AdbOptions => ({
    timeoutMs: Math.max(1, deadline - now()),
  });

  // A failed read counts as no line yet; the wait's deadline still applies.
  const readLog = (serial: string, pid: string | undefined, budget: AdbOptions): Promise<string> =>
    adb.run(serial, ADB.jsLog(pid), budget).catch(() => "");

  // A dump can fail while the screen is still changing; that counts as absent.
  const dumpXml = async (serial: string, budget: AdbOptions = OWN_LIMIT): Promise<string> =>
    (await adb.bytes(serial, ADB.dumpViews, budget).catch(() => Buffer.alloc(0))).toString("utf8");

  const hasView = async (
    serial: string,
    app: AppState,
    id: string,
    budget: AdbOptions
  ): Promise<boolean> => {
    const xml = await dumpXml(serial, budget);
    if (hasReadyView(xml, [E2E_ID.SCREENSHOT_FRAME])) app.frameSeen = true;
    if (showsApp(xml)) app.appSeen = true;
    return hasReadyView(xml, [id]);
  };

  const refuseDialog = async (target: Target) => {
    const dialog = systemDialog(await adb.run(target.serial, ADB.visibleWindows));
    if (dialog === undefined) return;
    const what =
      dialog.kind === DIALOG.ANR
        ? `an "isn't responding" (ANR) dialog for ${dialog.process}`
        : `a crash dialog for ${dialog.process}`;
    throw new Error(`${what} covers the screen on ${target.name}; no still saved`);
  };

  // Output that may span lines, as one line for a warning: its first lines.
  const oneLine = (text: string): string =>
    text
      .split("\n")
      .map((part) => part.trim())
      .filter(Boolean)
      .slice(0, ONE_LINE_PARTS)
      .join(" / ");

  // The view dump's text, or why there is none, as uiautomator can print an
  // error in place of the views and still exit 0.
  const sheetDump = async (serial: string): Promise<{ xml: string } | { error: string }> => {
    try {
      const out = (await adb.bytes(serial, ADB.dumpViews)).toString("utf8");
      return out.includes("<hierarchy")
        ? { xml: out }
        : { error: oneLine(out) || "the dump printed nothing" };
    } catch (e) {
      return { error: oneLine(e instanceof Error ? e.message : String(e)) || "the dump failed" };
    }
  };

  // The app's crash report sheet is drawn inside the app, where only a view
  // dump sees it; with no dump the capture goes on, warned and counted.
  const refuseCrashSheet = async (target: Target) => {
    const tally = sheetChecks.get(target.serial) ?? { checks: 0, failed: 0 };
    sheetChecks.set(target.serial, tally);
    tally.checks += 1;
    const dump = await sheetDump(target.serial);
    if ("error" in dump) {
      tally.failed += 1;
      warn(
        `[capture] ${target.name}: no view dump for the crash report sheet check (${dump.error}); the capture goes on unchecked`
      );
      return;
    }
    if (!hasReadyView(dump.xml, [E2E_ID.CRASH_REPORT_PROMPT])) return;
    throw new Error(
      `the app's crash report sheet covers the screen on ${target.name}; no still saved`
    );
  };

  // The token's ready line, else why it is missing; `none` if no line names it.
  // A shot whose steps failed fails here, as on iOS.
  const lineOf = <None>(log: string, token: string, none: None) => {
    const failed = stepsFailedOf(log, token);
    if (failed !== undefined) {
      throw new Error(`token ${token} ${SCREENSHOT_STAGE.STEPS_FAILED}: ${failed}`);
    }
    return readyLineOf(log, token) ?? (hasUnreadableReadyLine(log, token) ? UNREADABLE : none);
  };

  const isReady = async (
    target: Target,
    request: CaptureRequest,
    pid: string,
    budget: AdbOptions
  ): Promise<ReadyLine | typeof VIEW_ONLY | typeof UNREADABLE | undefined> => {
    const { serial } = target;
    const app = await appOf(serial);
    if (app.build === BUILD.DEBUG) {
      return lineOf(await readLog(serial, pid, budget), request.token, undefined);
    }
    // Hermes release bundles are built with --minify false, so metro's terser
    // keeps console.log (release-bundle.test.ts); with no router line, the
    // frame rule decides at the deadline.
    if (app.routerOn === undefined) {
      app.routerOn = parseRouterMode(await readLog(serial, pid, budget));
      if (app.routerOn === false) {
        app.modeOff = LOGGED_OFF;
        throw new Error(`${target.name} ${LOGGED_OFF}`);
      }
    }
    if (!(await hasView(serial, app, screenshotTokenReadyId(request.token), budget))) return;
    // The ready line names the clock; a read that missed it polls again.
    return lineOf(await readLog(serial, pid, budget), request.token, VIEW_ONLY);
  };

  // A build older than the clock on the ready line keeps the pinned clock.
  const clockOf = (line: ReadyLine, shot: string): string => {
    if (line.clock !== undefined) return line.clock;
    warn(`[capture] ${shot}: the app named no clock; the status bar shows ${PINNED_CLOCK}`);
    return PINNED_CLOCK;
  };

  // The app's pids, none when it has no process, undefined when adb failed.
  // Two pids mean a restart is under way, so neither is taken yet.
  const pidsRead = (serial: string, budget: AdbOptions): Promise<string[] | undefined> =>
    adb.run(serial, ADB.appPid, budget).then(
      (out) => out.split(/\s+/).filter(Boolean),
      () => undefined
    );

  const pidOf = async (serial: string, budget: AdbOptions): Promise<string | undefined> => {
    const pids = await pidsRead(serial, budget);
    return pids?.length === 1 ? pids[0] : undefined;
  };

  // Whether the app's screenshot router runs; undefined before it starts.
  const routerMode = async (serial: string, deadline: number): Promise<boolean | undefined> => {
    const pid = await pidOf(serial, timeLeft(deadline));
    if (pid === undefined) return undefined;
    return parseRouterMode(await readLog(serial, pid, timeLeft(deadline)));
  };

  const appOf = async (serial: string): Promise<AppState> => {
    const known = apps.get(serial);
    if (known) return known;
    const app: AppState = {
      build: parseBuildKind(await adb.run(serial, ADB.packageInfo)),
      loaded: false,
      frameSeen: false,
      appSeen: false,
      routerOn: undefined,
      modeOff: undefined,
    };
    apps.set(serial, app);
    return app;
  };

  const isRunning = async (serial: string): Promise<boolean> =>
    ((await pidsRead(serial, OWN_LIMIT))?.length ?? 0) > 0;

  // A mapping that already sends the port to the same host port is used as
  // it is; one that sends it elsewhere belongs to someone else and is refused.
  const reversePort = async (target: Target, port: number) => {
    const wanted = `tcp:${port}`;
    const current = reverseTarget(await adb.run(target.serial, ADB.reverseList), port);
    if (current === wanted) return;
    if (current !== undefined) {
      throw new Error(
        `${target.name} already sends ${wanted} to ${current}: remove it with adb reverse --remove ${wanted}, or run Metro on another port`
      );
    }
    await adb.run(target.serial, ADB.reverse(port));
    reversed.set(target.serial, port);
  };

  // Expo's docs: an app-specific link reaches a development build only once
  // the project is open in it, so the launcher loads the bundle first.
  const loadBundle = async (target: Target) => {
    if (devServer === undefined) {
      throw new Error(`${target.name} runs a development build: pass --dev-server=<Metro URL>`);
    }
    const server = new URL(devServer);
    if (LOCAL_HOSTS.has(server.hostname)) await reversePort(target, writtenPort(devServer));
    parseLaunch(await adb.run(target.serial, ADB.open(devLaunchUrl(devServer), BUILD.RELEASE)));
    const deadline = now() + BUNDLE_TIMEOUT_MS;
    let mode = await routerMode(target.serial, deadline);
    while (mode === undefined) {
      if (now() >= deadline) {
        throw new Error(
          `${target.name} did not load the bundle from ${devServer} in ${BUNDLE_TIMEOUT_MS} ms`
        );
      }
      await sleep(POLL_MS);
      mode = await routerMode(target.serial, deadline);
    }
    if (!mode) {
      throw new Error(
        `${devServer} serves the app outside screenshot mode: start Metro with EXPO_PUBLIC_SCREENSHOT_MODE=1`
      );
    }
  };

  return {
    prepare: async (target, { locale, theme }) => {
      const { serial } = target;
      if (!devices.has(serial)) {
        devices.set(serial, { saved: await save(serial), demoOn: false, unrestored: new Set() });
      }
      const state = stateOf(target);
      for (const step of RESTORE_STEPS) state.unrestored.add(step);
      if (!state.demoOn) {
        await enterDemo(serial);
        state.demoOn = true;
      }
      if (state.locale !== locale) {
        await adb.run(serial, ADB.setAppLocales(locale));
        state.locale = locale;
      }
      if (state.night !== NIGHT_FOR[theme]) {
        await adb.run(serial, ADB.setNight(NIGHT_FOR[theme]));
        state.night = NIGHT_FOR[theme];
      }
    },

    open: async (target, request) => {
      const app = await appOf(target.serial);
      if (app.modeOff !== undefined) throw new Error(`${target.name} ${app.modeOff}`);
      if (app.build === BUILD.DEBUG) {
        if (!app.loaded || !(await isRunning(target.serial))) {
          app.loaded = false;
          await loadBundle(target);
          app.loaded = true;
        }
      }
      parseLaunch(await adb.run(target.serial, ADB.open(request.url, app.build)));
    },

    // Each poll checks the app still runs, so a crash fails the shot at once;
    // a failed pid read counts as running. Each read gets only the time left,
    // and an answer that comes back after the deadline is not taken.
    waitUntilReady: async (target, request, timeoutMs) => {
      const shot = `${request.screen} (${request.locale}, token ${request.token})`;
      const deadline = now() + timeoutMs;
      let several: string[] = [];
      let missed: typeof VIEW_ONLY | typeof UNREADABLE | undefined;
      for (;;) {
        const pids = await pidsRead(target.serial, timeLeft(deadline));
        if (pids?.length === 0) {
          throw new Error(`${ANDROID_PACKAGE_ID} stopped on ${target.name} while ${shot} loaded`);
        }
        several = pids !== undefined && pids.length > 1 ? pids : [];
        const ready =
          pids?.length === 1
            ? await isReady(target, request, pids[0], timeLeft(deadline))
            : undefined;
        // Each poll's read replaces what an earlier one missed.
        missed = ready === VIEW_ONLY || ready === UNREADABLE ? ready : undefined;
        if (typeof ready === "object" && now() <= deadline) {
          const setClock = ADB.demoClock(clockOf(ready, shot));
          await adb.run(target.serial, setClock, timeLeft(deadline));
          if (now() > deadline) {
            throw new Error(`${shot} set its status-bar clock after ${timeoutMs} ms`);
          }
          await sleep(CLOCK_SETTLE_MS);
          return;
        }
        if (now() >= deadline) {
          const app = await appOf(target.serial);
          const guess = app.routerOn === undefined && app.appSeen && !app.frameSeen;
          if (app.build === BUILD.RELEASE && guess) {
            app.modeOff = NO_FRAME;
            throw new Error(`${target.name} ${NO_FRAME}`);
          }
          const restart =
            several.length > 0
              ? `; ${ANDROID_PACKAGE_ID} still had ${several.length} processes`
              : "";
          let noLine = "";
          if (missed === VIEW_ONLY) {
            noLine = "; its view showed ready, but its log had no ready line";
          } else if (missed === UNREADABLE) {
            noLine = "; its log's ready line could not be read";
          }
          throw new Error(
            `${shot} was not ready on ${target.name} after ${timeoutMs} ms${restart}${noLine}`
          );
        }
        await sleep(POLL_MS);
      }
    },

    // The ready signal can come while a dialog or the crash report sheet
    // covers the app, so the screen is checked on both sides of the capture.
    screenshot: async (target, outPath) => {
      await refuseDialog(target);
      await refuseCrashSheet(target);
      const png = await adb.bytes(target.serial, ADB.screencap);
      pngSize(png);
      await refuseDialog(target);
      await refuseCrashSheet(target);
      await write(outPath, png);
    },

    // Every step runs even when one fails, so one bad command does not leave
    // the rest of the device changed. A failed step stays owed, with what was
    // saved, so the next restore retries it and the next prepare keeps the
    // device's own settings as the baseline.
    restore: async (target) => {
      const { serial } = target;
      apps.delete(serial);
      const tally = sheetChecks.get(serial);
      sheetChecks.delete(serial);
      if (tally && tally.failed > 0) {
        warn(
          `[capture] ${target.name}: ${tally.failed} of ${tally.checks} crash report sheet checks had no view dump; those checks could not look for the sheet`
        );
      }
      const errors: string[] = [];
      const state = devices.get(serial);
      if (state) {
        const { night, appLocales, demoAllowed } = state.saved;
        const commands: Record<RestoreStep, readonly string[]> = {
          [RESTORE_STEP.DEMO]: ADB.demoExit,
          [RESTORE_STEP.DEMO_ALLOWED]: ADB.setDemoAllowed(demoAllowed),
          [RESTORE_STEP.NIGHT]: ADB.setNight(night),
          [RESTORE_STEP.LOCALES]: ADB.setAppLocales(appLocales),
        };
        // The device leaves capture settings; the next prepare sets all again.
        state.demoOn = false;
        state.locale = undefined;
        state.night = undefined;
        for (const step of RESTORE_STEPS.filter((s) => state.unrestored.has(s))) {
          await adb.run(serial, commands[step]).then(
            () => state.unrestored.delete(step),
            (e: unknown) => errors.push(String(e))
          );
        }
        if (state.unrestored.size === 0) devices.delete(serial);
      }
      const port = reversed.get(serial);
      if (port !== undefined) {
        await adb.run(serial, ADB.reverseRemove(port)).then(
          () => reversed.delete(serial),
          (e: unknown) => errors.push(String(e))
        );
      }
      if (errors.length > 0) {
        throw new Error(`Could not restore ${target.name}: ${errors.join("; ")}`);
      }
    },
  };
};

const MAX_OUTPUT = 128 * 1024 * 1024;

/** The part of node's execFile the adb runner uses. */
export type ExecFile = (
  file: string,
  args: readonly string[],
  options: ExecFileOptions & { encoding: "buffer" },
  callback: (error: (Error & { killed?: boolean }) | null, stdout: Buffer, stderr: Buffer) => void
) => void;

// SIGKILL, since a hung adb transfer may ignore SIGTERM.
export const createAdb = (exec: ExecFile): Adb => {
  const call = (serial: string, args: readonly string[], options?: AdbOptions) =>
    new Promise<Buffer>((resolve, reject) => {
      const timeout = Math.min(adbTimeoutMs(args), options?.timeoutMs ?? Infinity);
      exec(
        "adb",
        ["-s", serial, ...args],
        { encoding: "buffer", maxBuffer: MAX_OUTPUT, timeout, killSignal: "SIGKILL" },
        (error, stdout, stderr) => {
          if (!error) return resolve(stdout);
          const command = `adb ${args.join(" ")} on ${serial}`;
          if (error.killed) return reject(new Error(`${command} timed out after ${timeout} ms`));
          const detail = `${stderr.toString()}${stdout.toString()}`.trim();
          reject(new Error(`${command} failed: ${detail || error.message}`));
        }
      );
    });
  return {
    run: async (serial, args, options) => (await call(serial, args, options)).toString("utf8"),
    bytes: call,
  };
};

const nodeExecFile: ExecFile = (file, args, options, callback) =>
  void execFile(file, args, options, callback);

export const systemAdb: Adb = createAdb(nodeExecFile);

export const createSystemAndroidDriver = (opts: { devServer?: string }): CaptureDriver =>
  createAndroidDriver({
    ...opts,
    adb: systemAdb,
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    writeFile: async (file, bytes) => {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
    },
  });
