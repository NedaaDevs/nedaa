/** adb commands the Android capture driver runs, and their readers. */

import { ANDROID_PACKAGE_ID, DEV_LAUNCHER_SCHEME } from "@/constants/App";
import { SCREENSHOT_READY_LOG, SCREENSHOT_STAGE } from "@/constants/Screenshot";
import { parseReadyLine, type ReadyLine } from "@/screenshot-mode/readyLine";
import { crc32 } from "node:zlib";
import { PINNED_CLOCK, androidDemoClock } from "@/screenshot-mode/statusClock";

/** How the installed app was built: Debug runs Expo's development launcher. */
export const BUILD = { DEBUG: "debug", RELEASE: "release" } as const;
export type BuildKind = (typeof BUILD)[keyof typeof BUILD];

export const NIGHT = { YES: "yes", NO: "no", AUTO: "auto" } as const;
export type NightMode = (typeof NIGHT)[keyof typeof NIGHT];

const DEMO_ACTION = "com.android.systemui.demo";
const DEMO_ALLOWED = "sysui_demo_allowed";
const SETTING_UNSET = "null";

// React Native logs the app's console under this tag.
const JS_TAG = "ReactNativeJS";

// `adb shell` joins its arguments into one line for the device's shell, so
// any value with spaces, `&` or `?` is quoted first.
export const shellQuote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`;

const shell = (...args: string[]): string[] => ["shell", ...args];
const demo = (command: string, ...extras: string[]): string[] =>
  shell("am", "broadcast", "-a", DEMO_ACTION, "-e", "command", command, ...extras);
const demoClock = (clock: string) => demo("clock", "-e", "hhmm", androidDemoClock(clock));

/** Arguments after `adb -s <serial>`. */
export const ADB = {
  bootCompleted: shell("getprop", "sys.boot_completed"),
  getNight: shell("cmd", "uimode", "night"),
  setNight: (mode: NightMode) => shell("cmd", "uimode", "night", mode),
  getAppLocales: shell("cmd", "locale", "get-app-locales", ANDROID_PACKAGE_ID, "--user", "0"),
  // No --locales sets an empty list, which hands the app back to the device.
  setAppLocales: (tags: string) => [
    ...shell("cmd", "locale", "set-app-locales", ANDROID_PACKAGE_ID, "--user", "0"),
    ...(tags === "" ? [] : ["--locales", shellQuote(tags)]),
  ],
  getDemoAllowed: shell("settings", "get", "global", DEMO_ALLOWED),
  setDemoAllowed: (value: string | null) =>
    value === null
      ? shell("settings", "delete", "global", DEMO_ALLOWED)
      : shell("settings", "put", "global", DEMO_ALLOWED, value),
  // The pinned clock, a full charged battery, full bars, no notification icons.
  demoEnter: [
    demo("enter"),
    demoClock(PINNED_CLOCK),
    demo("battery", "-e", "level", "100", "-e", "plugged", "false", "-e", "powersave", "false"),
    demo("network", "-e", "wifi", "show", "-e", "level", "4", "-e", "fully", "true"),
    demo("network", "-e", "mobile", "show", "-e", "level", "4", "-e", "datatype", "none"),
    demo("notifications", "-e", "visible", "false"),
  ],
  // The status bar's clock, from HH:mm.
  demoClock,
  demoExit: demo("exit"),
  // -p sends the link to this app alone, so no chooser or prompt can show.
  // A release build is stopped first (-S), so the link is read on a cold
  // start. A development build gets the link while it runs: its launcher
  // cannot take a link on a cold start.
  open: (url: string, build: BuildKind) =>
    shell(
      "am",
      "start",
      ...(build === BUILD.RELEASE ? ["-S"] : []),
      "-W",
      "-a",
      "android.intent.action.VIEW",
      "-d",
      shellQuote(url),
      "-p",
      ANDROID_PACKAGE_ID
    ),
  packageInfo: shell("dumpsys", "package", ANDROID_PACKAGE_ID),
  // Empty when the app has no process; only an adb failure exits non-zero.
  appPid: shell("pidof", ANDROID_PACKAGE_ID, "||", "true"),
  reverse: (port: number) => ["reverse", `tcp:${port}`, `tcp:${port}`],
  reverseList: ["reverse", "--list"],
  reverseRemove: (port: number) => ["reverse", "--remove", `tcp:${port}`],
  dumpViews: ["exec-out", "uiautomator", "dump", "/dev/tty"],
  // The windows on screen now, top first (WindowManagerService.dumpWindows).
  visibleWindows: shell("dumpsys", "window", "visible"),
  // The app's console, as bare messages; a pid keeps out an earlier process.
  jsLog: (pid?: string) =>
    shell(
      "logcat",
      "-d",
      "-v",
      "raw",
      ...(pid === undefined ? [] : [`--pid=${pid}`]),
      "-s",
      JS_TAG
    ),
  screencap: ["exec-out", "screencap", "-p"],
} as const;

// Expo's launch-URL flags for automation: no onboarding, no Tools button, no
// dev menu at start, for this launch only.
const DEV_LAUNCH_FLAGS =
  "__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1";

/** The launcher URL that loads a dev server's bundle into the Debug build. */
export const devLaunchUrl = (devServer: string): string =>
  `${DEV_LAUNCHER_SCHEME}://?__expo_url=${encodeURIComponent(devServer)}&${DEV_LAUNCH_FLAGS}`;

/** Reads `dumpsys package`: a DEBUGGABLE package is a development build. */
export const parseBuildKind = (out: string): BuildKind => {
  const flags = /pkgFlags=\[([^\]]*)\]/.exec(out)?.[1];
  if (flags === undefined) throw new Error(`${ANDROID_PACKAGE_ID} is not installed: ${out.trim()}`);
  return flags.split(/\s+/).includes("DEBUGGABLE") ? BUILD.DEBUG : BUILD.RELEASE;
};

export const parseNightMode = (out: string): NightMode => {
  const mode = /Night mode: (\S+)/.exec(out)?.[1];
  const known = Object.values(NIGHT).find((value) => value === mode);
  if (!known) throw new Error(`Unknown night mode "${mode ?? out.trim()}"; it cannot be restored`);
  return known;
};

/** The app's language list as set-app-locales takes it; empty when unset. */
export const parseAppLocales = (out: string): string => {
  const list = /are \[([^\]]*)\]/.exec(out)?.[1];
  if (list === undefined) throw new Error(`Cannot read the app's languages from: ${out.trim()}`);
  return list;
};

/** The demo-mode setting; null when the device never set it. */
export const parseDemoAllowed = (out: string): string | null => {
  const value = out.trim();
  return value === SETTING_UNSET ? null : value;
};

const DELIVERED_TO_TOP = "intent has been delivered to currently running top-most instance";

export type Launch = { state: string; totalMs: number };

export const parseLaunch = (out: string): Launch => {
  const error = /^Error.*$/m.exec(out)?.[0];
  if (error) throw new Error(`The link did not open the app: ${error}`);
  const activity = /^Activity: (\S+)/m.exec(out)?.[1];
  // AOSP's am names no activity when the running one takes the intent.
  const deliveredToTop = out.includes(DELIVERED_TO_TOP) && activity === undefined;
  if (!deliveredToTop && !activity?.startsWith(`${ANDROID_PACKAGE_ID}/`)) {
    throw new Error(`The link opened ${activity ?? "no activity"}, not ${ANDROID_PACKAGE_ID}`);
  }
  return {
    state: /^LaunchState: (\S+)/m.exec(out)?.[1] ?? "UNKNOWN",
    totalMs: Number(/^TotalTime: (\d+)/m.exec(out)?.[1] ?? Number.NaN),
  };
};

const logLines = (log: string): string[] => log.split("\n").map((line) => line.trimEnd());

/** The ready line for this shot's token, or undefined while the log has none. */
export const readyLineOf = (log: string, token: string): ReadyLine | undefined =>
  logLines(log)
    .map(parseReadyLine)
    .find((line) => line?.token === token && line.stage === SCREENSHOT_STAGE.READY) ?? undefined;

// The app logs a failed shot's reason on this tag just before its line.
const APP_LOG = "[screenshot] ";

/** Why the shot's steps failed; undefined while the log names no failure. */
export const stepsFailedOf = (log: string, token: string): string | undefined => {
  const lines = logLines(log);
  const at = lines.findIndex((line) => {
    const read = parseReadyLine(line);
    return read?.token === token && read.stage === SCREENSHOT_STAGE.STEPS_FAILED;
  });
  if (at === -1) return undefined;
  const said = lines
    .slice(0, at)
    .reverse()
    .find((line) => line.startsWith(APP_LOG));
  return said === undefined ? "the app logged no reason" : said.slice(APP_LOG.length);
};

/** Whether a line names this token as a ready line but cannot be read. */
export const hasUnreadableReadyLine = (log: string, token: string): boolean =>
  logLines(log).some(
    (line) => line.startsWith(`${SCREENSHOT_READY_LOG} ${token} `) && parseReadyLine(line) === null
  );

// The line the app's screenshot router logs as it starts listening for
// links (src/screenshot-mode/router.ts).
const ROUTER_LINE =
  /\[screenshot\] installScreenshotRouter called, IS_SCREENSHOT_MODE=(true|false)/;

/** Whether the router runs in screenshot mode; undefined before it starts. */
export const parseRouterMode = (log: string): boolean | undefined => {
  const mode = ROUTER_LINE.exec(log)?.[1];
  return mode === undefined ? undefined : mode === "true";
};

/** Whether a uiautomator dump holds a view with one of the ids. */
export const hasReadyView = (xml: string, ids: readonly string[]): boolean =>
  ids.some((id) => xml.includes(`content-desc="${id}"`) || xml.includes(`resource-id="${id}"`));

export const DIALOG = { ANR: "anr", CRASH: "crash" } as const;
export type DialogKind = (typeof DIALOG)[keyof typeof DIALOG];

// AOSP titles the windows "Application Not Responding: <process>"
// (AppNotRespondingDialog) and "Application Error: <process>"
// (AppErrorDialog); `dumpsys window` prints each inside Window{...}.
const DIALOG_WINDOW =
  /Window\{[^}]*?(Application Not Responding|Application Error): ([^\s}]+)[^}]*\}/;

/** A system dialog covering the screen, from `dumpsys window visible`. */
export const systemDialog = (dump: string): { kind: DialogKind; process: string } | undefined => {
  const match = DIALOG_WINDOW.exec(dump);
  if (!match) return undefined;
  const kind = match[1] === "Application Error" ? DIALOG.CRASH : DIALOG.ANR;
  return { kind, process: match[2] };
};

const NODE = /<node\b[^>]*>/g;
const FILLED = /\b(?:text|content-desc)="[^"]+"/;

/**
 * Whether a uiautomator dump shows the app's own text or labels. The splash
 * screen is the app's window with neither, so it does not count.
 */
export const showsApp = (xml: string): boolean =>
  (xml.match(NODE) ?? []).some(
    (node) => node.includes(`package="${ANDROID_PACKAGE_ID}"`) && FILLED.test(node)
  );

// One adb call may take this long before it is killed.
export const ADB_TIMEOUT_MS = 30_000;
// A uiautomator dump waits for the screen to go idle, which takes 45 s and
// more on a loaded emulator.
const DUMP_TIMEOUT_MS = 90_000;
// am start -W waits for the activity's first frame, slow on a cold start.
const LAUNCH_TIMEOUT_MS = 120_000;

/** How long one adb call may run. */
export const adbTimeoutMs = (args: readonly string[]): number => {
  if (args.join(" ") === ADB.dumpViews.join(" ")) return DUMP_TIMEOUT_MS;
  if (args[0] === "shell" && args[1] === "am" && args[2] === "start") return LAUNCH_TIMEOUT_MS;
  return ADB_TIMEOUT_MS;
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export type PixelSize = { width: number; height: number };

// Each chunk: a 4-byte length, a 4-byte type, the data, a CRC of type and data.
const CHUNK_OVERHEAD = 12;

/**
 * The size of a complete PNG. Throws unless IHDR comes first, every chunk's
 * CRC matches, and IEND ends the bytes, so a cut-short capture is refused.
 */
export const pngSize = (png: Buffer): PixelSize => {
  if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error(`The capture is not a PNG: ${png.subarray(0, 80).toString("utf8")}`);
  }
  const incomplete = () => new Error(`The capture is not a complete PNG (${png.length} bytes)`);
  let at = PNG_SIGNATURE.length;
  let first = true;
  while (at + CHUNK_OVERHEAD <= png.length) {
    const length = png.readUInt32BE(at);
    const end = at + CHUNK_OVERHEAD + length;
    if (end > png.length) throw incomplete();
    const type = png.toString("latin1", at + 4, at + 8);
    if (crc32(png.subarray(at + 4, end - 4)) !== png.readUInt32BE(end - 4)) throw incomplete();
    if (first && (type !== "IHDR" || length !== 13)) throw incomplete();
    if (type === "IEND") {
      if (end !== png.length) throw incomplete();
      return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
    }
    first = false;
    at = end;
  }
  throw incomplete();
};

/** Where the device sends a port, from `adb reverse --list`. */
export const reverseTarget = (list: string, port: number): string | undefined => {
  for (const row of list.split("\n")) {
    const [device, host] = row.trim().split(/\s+/).slice(-2);
    if (device === `tcp:${port}` && host !== undefined) return host;
  }
  return undefined;
};
