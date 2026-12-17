import { execFile, spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import {
  SCREENSHOT_LAUNCH_ARGUMENT,
  SCREENSHOT_READY_FILE,
  SCREENSHOT_STAGE,
} from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import type { Target } from "../devices.ts";
import type { Locale } from "../locales.ts";
import type { CaptureDriver, CaptureRequest, Recording } from "./driver.ts";
import { isShotClock } from "@/screenshot-mode/readyLine";
import { PINNED_CLOCK, iosStatusTime } from "@/screenshot-mode/statusClock";

const BUNDLE_ID = "dev.nedaa.app";
// Expo's documented launch-URL flags for automation: no onboarding, no
// Tools button, no dev menu at start, for this launch only.
const DEV_LAUNCH_FLAGS = {
  __expo_disable_onboarding: "1",
  __expo_disable_fab: "1",
  __expo_disable_auto_launch: "1",
} as const;
// The launcher opens the URL after --initialUrl with no tap.
const devLaunchArgs = (devServer: string) => {
  const url = new URL(devServer);
  for (const [key, value] of Object.entries(DEV_LAUNCH_FLAGS)) url.searchParams.set(key, value);
  return ["--initialUrl", url.toString()];
};

// How often the ready file is read while a capture waits.
const POLL_MS = 150;

// The region iOS pairs with each app language, for dates and digits.
const REGION: Record<Locale, string> = {
  [AppLocale.EN]: "US",
  [AppLocale.AR]: "SA",
  [AppLocale.MS]: "MY",
  [AppLocale.UR]: "PK",
};

/** What the driver needs from the host; tests pass a fake. */
export type IosIo = Readonly<{
  exec: (cmd: string, args: readonly string[]) => Promise<string>;
  // The file's text, or null when it does not exist.
  readText: (file: string) => string | null;
  // Starts `xcrun <args>` as a recorder; resolves once it is recording.
  record: (args: readonly string[]) => Promise<{ stop: () => Promise<void> }>;
  remove: (file: string) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}>;

const run = promisify(execFile);

// recordVideo writes this to stderr once it is recording.
const RECORDING_STARTED = "Recording started";

// Runs a recorder until stop() sends the Ctrl-C it waits for to finish the file.
const startRecorder = (args: readonly string[]) =>
  new Promise<{ stop: () => Promise<void> }>((resolve, reject) => {
    const child = spawn("xcrun", [...args], { stdio: ["ignore", "ignore", "pipe"] });
    const exited = new Promise<void>((done) => child.once("exit", () => done()));
    let log = "";
    const stop = async () => {
      if (child.exitCode === null) child.kill("SIGINT");
      await exited;
    };
    child.stderr.on("data", (chunk: Buffer) => {
      log += chunk.toString();
      if (log.includes(RECORDING_STARTED)) resolve({ stop });
    });
    child.once("exit", (code) => reject(new Error(`recordVideo exited ${code}: ${log.trim()}`)));
  });

const HOST_IO: IosIo = {
  exec: async (cmd, args) => (await run(cmd, [...args], { encoding: "utf8" })).stdout,
  readText: (file) => {
    try {
      return readFileSync(file, "utf8");
    } catch {
      return null;
    }
  },
  record: startRecorder,
  remove: (file) => rmSync(file, { force: true }),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

// The clock is kept as the file had it, so a malformed one can be refused.
type Signal = { token: string; stage: string; error?: string; clock?: unknown };

// Reads a ready file; a half-written file reads as no signal yet. A file
// with no stage is the ready stage.
const readSignal = (text: string | null): Signal | null => {
  if (text === null) return null;
  try {
    const { token, stage, error, clock }: Partial<Record<keyof Signal, unknown>> = JSON.parse(text);
    if (typeof token !== "string") return null;
    return {
      token,
      stage: typeof stage === "string" ? stage : SCREENSHOT_STAGE.READY,
      error: typeof error === "string" ? error : undefined,
      clock,
    };
  } catch {
    return null;
  }
};

const ms = (value: number) => (value / 1000).toFixed(3).replace(/\.?0+$/, "");

// A film's errors lead with its shot id, so a failed sweep says which shot.
const label = (request: CaptureRequest) => {
  const where = `${request.screen}/${request.locale}/${request.theme}`;
  return request.id === undefined ? where : `${request.id} (${where})`;
};

export type IosOptions = Readonly<{
  // A screen as `simctl io <udid> enumerate` lists it, for a two-screen device.
  display?: string;
  // A development build's Metro URL; its launcher opens it with no tap.
  devServer?: string;
  // Where the driver reports what it could not check; console.warn by default.
  warn?: (message: string) => void;
}>;

/** Captures on an iOS simulator with simctl alone. */
export const createIosDriver = (io: IosIo = HOST_IO, opts: IosOptions = {}) => {
  const simctl = (...args: string[]) => io.exec("xcrun", ["simctl", ...args]);
  const warn = opts.warn ?? console.warn;

  // The clock the shot names; a build older than that field keeps the pinned
  // clock, and a clock that cannot be read fails the shot.
  const clockShown = (clock: unknown, request: CaptureRequest): string => {
    if (isShotClock(clock)) return clock;
    if (clock !== undefined) {
      const named = JSON.stringify(clock);
      throw new Error(`${label(request)}: the app named a clock it cannot read: ${named}`);
    }
    warn(
      `[capture] ${label(request)}: the app named no clock; the status bar shows ${PINNED_CLOCK}`
    );
    return PINNED_CLOCK;
  };
  const containers = new Map<string, string>();
  const appearances = new Map<string, string>();

  const readyFile = async (udid: string) => {
    let container = containers.get(udid);
    if (container === undefined) {
      container = (await simctl("get_app_container", udid, BUNDLE_ID, "data")).trim();
      containers.set(udid, container);
    }
    return path.join(container, "Documents", SCREENSHOT_READY_FILE);
  };

  // Polls the ready file until this request's token reports a stage `done`
  // accepts; `what` names the wait in the timeout error.
  const waitFor = async (
    serial: string,
    request: CaptureRequest,
    timeoutMs: number,
    what: string,
    done: (stage: string) => boolean
  ): Promise<Signal> => {
    const file = await readyFile(serial);
    const deadline = io.now() + timeoutMs;
    for (;;) {
      const signal = readSignal(io.readText(file));
      if (signal?.token === request.token) {
        if (signal.stage === SCREENSHOT_STAGE.STEPS_FAILED) {
          throw new Error(`${label(request)}: ${signal.error ?? "a step failed"}`);
        }
        if (done(signal.stage)) return signal;
      }
      if (io.now() >= deadline) {
        throw new Error(
          `${label(request)}: no ${what} for ${request.token} within ${timeoutMs} ms`
        );
      }
      await io.sleep(POLL_MS);
    }
  };

  const driver: CaptureDriver = {
    prepare: async ({ serial }, { theme }) => {
      if (!appearances.has(serial)) {
        // Besides light or dark, simctl may print "unsupported" or "unknown".
        const current = (await simctl("ui", serial, "appearance")).trim();
        if (current === "light" || current === "dark") appearances.set(serial, current);
      }
      await simctl("ui", serial, "appearance", theme);
      // iOS draws the real clock, battery and signal; pin them per capture.
      await simctl(
        "status_bar",
        serial,
        "override",
        "--time",
        iosStatusTime(PINNED_CLOCK),
        "--batteryState",
        "discharging",
        "--batteryLevel",
        "100",
        "--wifiBars",
        "3",
        "--cellularMode",
        "active",
        "--cellularBars",
        "4"
      );
    },

    open: async ({ serial }, request) => {
      io.remove(await readyFile(serial));
      await simctl(
        "launch",
        "--terminate-running-process",
        serial,
        BUNDLE_ID,
        "-AppleLanguages",
        `(${request.locale})`,
        "-AppleLocale",
        `${request.locale}_${REGION[request.locale]}`,
        `-${SCREENSHOT_LAUNCH_ARGUMENT}`,
        request.url,
        ...(opts.devServer === undefined ? [] : devLaunchArgs(opts.devServer))
      );
    },

    // Any stage counts: a film may finish its steps before the first poll.
    waitUntilReady: async ({ serial }, request, timeoutMs) => {
      const signal = await waitFor(serial, request, timeoutMs, "ready signal", () => true);
      const time = iosStatusTime(clockShown(signal.clock, request));
      await simctl("status_bar", serial, "override", "--time", time);
    },

    waitUntilStepsDone: async ({ serial }, request, timeoutMs) => {
      await waitFor(serial, request, timeoutMs, "steps-done signal", (stage) => {
        return stage === SCREENSHOT_STAGE.STEPS_DONE;
      });
    },

    // simctl records the screen, with no audio track, to a QuickTime movie.
    // avconvert re-encodes from headMs on; a copy would keep earlier frames.
    startRecording: async ({ serial }, outPath) => {
      const movie = `${outPath}.mov`;
      const display = opts.display === undefined ? [] : [`--display=${opts.display}`];
      const recorder = await io.record([
        "simctl",
        "io",
        serial,
        "recordVideo",
        "--codec=h264",
        ...display,
        "--force",
        movie,
      ]);
      const recording: Recording = {
        stop: async ({ headMs }) => {
          await recorder.stop();
          try {
            await io.exec("avconvert", [
              "--source",
              movie,
              "--output",
              outPath,
              "--preset",
              "PresetHighestQuality",
              "--start",
              ms(headMs),
              "--replace",
            ]);
          } finally {
            io.remove(movie);
          }
        },
      };
      return recording;
    },

    screenshot: async ({ serial }, outPath) => {
      const display = opts.display === undefined ? [] : [`--display=${opts.display}`];
      await simctl("io", serial, "screenshot", "--type=png", ...display, outPath);
    },

    restore: async ({ serial }) => {
      await simctl("status_bar", serial, "clear");
      const appearance = appearances.get(serial);
      if (appearance !== undefined) await simctl("ui", serial, "appearance", appearance);
    },
  };
  return driver;
};
