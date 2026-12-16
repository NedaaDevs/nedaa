import { describe, expect, test } from "bun:test";
import { ANDROID_PACKAGE_ID, APP_SCHEME } from "@/constants/App";
import { E2E_ID } from "@/constants/E2E";
import { AppLocale } from "@/enums/app";
import { PLATFORM, type Target } from "../devices.ts";
import { ADB, BUILD, NIGHT, devLaunchUrl } from "./android-adb.ts";
import { createAdb, createAndroidDriver, writtenPort, type Adb, type ExecFile } from "./android.ts";
import { completePng } from "./png-fixture.ts";
import type { CaptureRequest } from "./driver.ts";
import { PINNED_CLOCK } from "@/screenshot-mode/statusClock";

const TARGET: Target = {
  platform: PLATFORM.ANDROID,
  serial: "emulator-5554",
  name: "Capture_Emulator",
  model: "Capture_Emulator",
  running: true,
};

const REQUEST: CaptureRequest = {
  screen: "qibla",
  locale: AppLocale.AR,
  theme: "dark",
  seed: "istanbul-pointing-141",
  token: "t1",
  url: `${APP_SCHEME}://screenshot/qibla?locale=ar&seed=istanbul-pointing-141&theme=dark&shot=t1`,
  steps: [],
};

// A shot's clock that differs from the pinned one, so a fallback shows.
const SHOT_CLOCK = "10:46";
const READY_LINE = `[screenshot-ready] t1 clock=${SHOT_CLOCK}\n`;

const COLD_LAUNCH = `Status: ok\nLaunchState: COLD\nActivity: ${ANDROID_PACKAGE_ID}/.MainActivity\nTotalTime: 900\n`;
const PNG = completePng(1080, 2424);

type Reply = string | Error | ((call: number) => string | Error);

/** An adb that answers by command line and records every call. */
const fakeAdb = (replies: Record<string, Reply> = {}) => {
  const calls: string[] = [];
  // The time limit each call was given, by command line.
  const limits: { line: string; timeoutMs?: number }[] = [];
  const counts = new Map<string, number>();
  const answer = (serial: string, args: readonly string[]): string => {
    const line = args.join(" ");
    calls.push(`${serial}: ${line}`);
    const n = (counts.get(line) ?? 0) + 1;
    counts.set(line, n);
    const reply = replies[line];
    const value = typeof reply === "function" ? reply(n) : reply;
    if (value instanceof Error) throw value;
    return value ?? "";
  };
  const adb: Adb = {
    run: async (serial, args, options) => {
      limits.push({ line: args.join(" "), timeoutMs: options?.timeoutMs });
      return answer(serial, args);
    },
    bytes: async (serial, args, options) => {
      limits.push({ line: args.join(" "), timeoutMs: options?.timeoutMs });
      return Buffer.from(answer(serial, args), "latin1");
    },
  };
  return { adb, calls, limits };
};

const RELEASE_PACKAGE = "    pkgFlags=[ HAS_CODE ALLOW_CLEAR_USER_DATA ]\n";
const DEBUG_PACKAGE = "    pkgFlags=[ DEBUGGABLE HAS_CODE ALLOW_CLEAR_USER_DATA ]\n";

const DEVICE_STATE = {
  [ADB.packageInfo.join(" ")]: RELEASE_PACKAGE,
  [ADB.getNight.join(" ")]: "Night mode: no",
  [ADB.getAppLocales.join(" ")]: `Locales for ${ANDROID_PACKAGE_ID} for user 0 are [en-US]`,
  [ADB.getDemoAllowed.join(" ")]: "null",
  [ADB.appPid.join(" ")]: "4242",
};

/** A clock that moves only when the driver sleeps. */
const fakeClock = () => {
  let t = 0;
  const advance = (ms: number) => void (t += ms);
  return { now: () => t, sleep: async (ms: number) => advance(ms), advance };
};

const driverWith = (
  replies: Record<string, Reply> = {},
  devServer?: string,
  clock = fakeClock()
) => {
  const { adb, calls, limits } = fakeAdb({ ...DEVICE_STATE, ...replies });
  const written: { path: string; bytes: Buffer }[] = [];
  const warnings: string[] = [];
  const driver = createAndroidDriver({
    adb,
    now: clock.now,
    sleep: clock.sleep,
    writeFile: async (path, bytes) => void written.push({ path, bytes }),
    warn: (message) => void warnings.push(message),
    ...(devServer === undefined ? {} : { devServer }),
  });
  const ran = () => calls.map((call) => call.replace(`${TARGET.serial}: `, ""));
  return { driver, calls, ran, written, limits, warnings };
};

const line = (args: readonly string[]) => args.join(" ");

describe("prepare", () => {
  test("saves the device's state before changing it", async () => {
    const { driver, ran } = driverWith();
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" });
    expect(ran().slice(0, 3)).toEqual([
      line(ADB.getNight),
      line(ADB.getAppLocales),
      line(ADB.getDemoAllowed),
    ]);
  });

  test("pins the status bar, then sets the app's language and night mode", async () => {
    const { driver, ran } = driverWith();
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" });
    expect(ran().slice(3)).toEqual([
      line(ADB.setDemoAllowed("1")),
      ...ADB.demoEnter.map(line),
      line(ADB.setAppLocales("ar")),
      line(ADB.setNight(NIGHT.YES)),
    ]);
  });

  test("sets the status bar up again after a demo command failed", async () => {
    const failing = line(ADB.demoEnter[1]);
    const { driver, ran } = driverWith({
      [failing]: (n) => (n === 1 ? new Error("adb: broadcast failed") : ""),
    });
    await expect(driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" })).rejects.toThrow(
      "broadcast failed"
    );
    const before = ran().length;
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" });
    const retry = ran().slice(before);
    expect(retry).not.toContain(line(ADB.getNight));
    expect(retry.slice(0, 1 + ADB.demoEnter.length)).toEqual([
      line(ADB.setDemoAllowed("1")),
      ...ADB.demoEnter.map(line),
    ]);
  });

  test("sets the status bar up once it has worked", async () => {
    const { driver, ran } = driverWith();
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" });
    const before = ran().length;
    await driver.prepare(TARGET, { locale: AppLocale.EN, theme: "dark" });
    expect(ran().slice(before)).toEqual([line(ADB.setAppLocales("en"))]);
  });

  test("changes only what differs from the last group", async () => {
    const { driver, ran } = driverWith();
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" });
    const before = ran().length;
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "light" });
    expect(ran().slice(before)).toEqual([line(ADB.setNight(NIGHT.NO))]);
  });
});

describe("restore", () => {
  test("puts back the status bar, night mode and app language it found", async () => {
    const { driver, ran } = driverWith();
    await driver.prepare(TARGET, { locale: AppLocale.UR, theme: "dark" });
    const before = ran().length;
    await driver.restore(TARGET);
    expect(ran().slice(before)).toEqual([
      line(ADB.demoExit),
      line(ADB.setDemoAllowed(null)),
      line(ADB.setNight(NIGHT.NO)),
      line(ADB.setAppLocales("en-US")),
    ]);
  });

  test("runs every step when one fails, then names the failure", async () => {
    const { driver, ran } = driverWith({ [line(ADB.demoExit)]: new Error("broadcast failed") });
    await driver.prepare(TARGET, { locale: AppLocale.EN, theme: "light" });
    await expect(driver.restore(TARGET)).rejects.toThrow("broadcast failed");
    expect(ran()).toContain(line(ADB.setAppLocales("en-US")));
  });

  test("retries only the step that failed, then lets the device go", async () => {
    const { driver, ran } = driverWith({
      [line(ADB.setNight(NIGHT.NO))]: (n) => (n === 1 ? new Error("cmd uimode failed") : ""),
    });
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" });
    await expect(driver.restore(TARGET)).rejects.toThrow("cmd uimode failed");
    const before = ran().length;
    await driver.restore(TARGET);
    expect(ran().slice(before)).toEqual([line(ADB.setNight(NIGHT.NO))]);
    const after = ran().length;
    await driver.restore(TARGET);
    expect(ran().length).toBe(after);
  });

  test("keeps what it first found after a failed restore", async () => {
    const { driver, ran } = driverWith({
      [line(ADB.setNight(NIGHT.NO))]: (n) => (n === 1 ? new Error("cmd uimode failed") : ""),
    });
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" });
    await expect(driver.restore(TARGET)).rejects.toThrow("cmd uimode failed");
    const before = ran().length;
    await driver.prepare(TARGET, { locale: AppLocale.AR, theme: "dark" });
    const again = ran().slice(before);
    expect(again).not.toContain(line(ADB.getNight));
    expect(again).toContain(line(ADB.setAppLocales("ar")));
    expect(again).toContain(line(ADB.setNight(NIGHT.YES)));
    const restored = ran().length;
    await driver.restore(TARGET);
    expect(ran().slice(restored)).toEqual([
      line(ADB.demoExit),
      line(ADB.setDemoAllowed(null)),
      line(ADB.setNight(NIGHT.NO)),
      line(ADB.setAppLocales("en-US")),
    ]);
  });

  test("does nothing on a device it never prepared", async () => {
    const { driver, calls } = driverWith();
    await driver.restore(TARGET);
    expect(calls).toEqual([]);
  });

  test("saves again after a restore, so a second run starts clean", async () => {
    const { driver, ran } = driverWith();
    await driver.prepare(TARGET, { locale: AppLocale.EN, theme: "light" });
    await driver.restore(TARGET);
    const before = ran().length;
    await driver.prepare(TARGET, { locale: AppLocale.EN, theme: "light" });
    expect(ran()[before]).toBe(line(ADB.getNight));
  });
});

describe("open in a release build", () => {
  test("stops the app and opens the link in it", async () => {
    const open = line(ADB.open(REQUEST.url, BUILD.RELEASE));
    const { driver, ran } = driverWith({ [open]: COLD_LAUNCH });
    await driver.open(TARGET, REQUEST);
    expect(ran()).toEqual([line(ADB.packageInfo), open]);
  });

  test("throws when the link reaches another activity", async () => {
    const chooser = COLD_LAUNCH.replace(
      `${ANDROID_PACKAGE_ID}/.MainActivity`,
      "android/com.android.internal.app.ResolverActivity"
    );
    const { driver } = driverWith({ [line(ADB.open(REQUEST.url, BUILD.RELEASE))]: chooser });
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow("ResolverActivity");
  });
});

describe("open in a development build", () => {
  const DEV_SERVER = "http://localhost:8097";
  const LAUNCH = line(ADB.open(devLaunchUrl(DEV_SERVER), BUILD.RELEASE));
  const LINK = line(ADB.open(REQUEST.url, BUILD.DEBUG));
  const LAUNCHER = COLD_LAUNCH.replace(
    ".MainActivity",
    "expo.modules.devlauncher.launcher.DevLauncherActivity"
  );
  const PID = "4242";
  const ROUTER = (on: boolean) =>
    `[screenshot] installScreenshotRouter called, IS_SCREENSHOT_MODE=${on}\n`;
  const APP_LOG = line(ADB.jsLog(PID));
  const NOT_RUNNING = "";

  test("loads the bundle, waits for the router, then sends the link to it", async () => {
    const { driver, ran } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [line(ADB.appPid)]: (n) => (n < 2 ? NOT_RUNNING : PID),
        [LAUNCH]: LAUNCHER,
        [APP_LOG]: (n) => (n < 2 ? 'Running "main"\n' : ROUTER(true)),
        [LINK]: COLD_LAUNCH,
      },
      DEV_SERVER
    );
    await driver.open(TARGET, REQUEST);
    expect(ran()).toEqual([
      line(ADB.packageInfo),
      line(ADB.reverseList),
      line(ADB.reverse(8097)),
      LAUNCH,
      line(ADB.appPid),
      line(ADB.appPid),
      APP_LOG,
      line(ADB.appPid),
      APP_LOG,
      LINK,
    ]);
  });

  test("uses a mapping that already sends the port to Metro", async () => {
    const { driver, ran } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [line(ADB.reverseList)]: "(reverse) tcp:8097 tcp:8097\n",
        [line(ADB.appPid)]: PID,
        [LAUNCH]: LAUNCHER,
        [APP_LOG]: ROUTER(true),
        [LINK]: COLD_LAUNCH,
      },
      DEV_SERVER
    );
    await driver.open(TARGET, REQUEST);
    await driver.restore(TARGET);
    expect(ran()).not.toContain(line(ADB.reverse(8097)));
    expect(ran()).not.toContain(line(ADB.reverseRemove(8097)));
  });

  test("refuses a port the device already sends elsewhere", async () => {
    const { driver, ran } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [line(ADB.reverseList)]: "(reverse) tcp:8097 tcp:8081\n",
      },
      DEV_SERVER
    );
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow(
      "Capture_Emulator already sends tcp:8097 to tcp:8081"
    );
    expect(ran()).not.toContain(line(ADB.reverse(8097)));
    expect(ran()).not.toContain(LAUNCH);
  });

  test("removes the mapping it made on restore, after a failed launch too", async () => {
    const { driver, ran } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [LAUNCH]: new Error("am start failed"),
      },
      DEV_SERVER
    );
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow("am start failed");
    const before = ran().length;
    await driver.restore(TARGET);
    expect(ran().slice(before)).toEqual([line(ADB.reverseRemove(8097))]);
  });

  test("sends the next link to the running app without loading again", async () => {
    const { driver, ran } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [line(ADB.appPid)]: PID,
        [LAUNCH]: LAUNCHER,
        [APP_LOG]: ROUTER(true),
        [LINK]: COLD_LAUNCH,
      },
      DEV_SERVER
    );
    await driver.open(TARGET, REQUEST);
    const first = ran().length;
    await driver.open(TARGET, REQUEST);
    expect(ran().slice(first)).toEqual([line(ADB.appPid), LINK]);
  });

  test("loads again when the app has stopped", async () => {
    const { driver, ran } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [line(ADB.appPid)]: (n) => (n === 2 ? NOT_RUNNING : PID),
        [LAUNCH]: LAUNCHER,
        [APP_LOG]: ROUTER(true),
        [LINK]: COLD_LAUNCH,
      },
      DEV_SERVER
    );
    await driver.open(TARGET, REQUEST);
    const first = ran().length;
    await driver.open(TARGET, REQUEST);
    expect(ran().slice(first)).toContain(LAUNCH);
  });

  test("gives each bundle read no more time than the load has left", async () => {
    const { driver, limits } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [line(ADB.appPid)]: (n) => (n < 3 ? NOT_RUNNING : PID),
        [LAUNCH]: LAUNCHER,
        [APP_LOG]: ROUTER(true),
        [LINK]: COLD_LAUNCH,
      },
      DEV_SERVER
    );
    await driver.open(TARGET, REQUEST);
    const reads = limits.filter((l) => l.line === line(ADB.appPid) || l.line === APP_LOG);
    expect(reads.map((l) => [l.line, l.timeoutMs])).toEqual([
      [line(ADB.appPid), 300_000],
      [line(ADB.appPid), 299_500],
      [line(ADB.appPid), 299_000],
      [APP_LOG, 299_000],
    ]);
  });

  test("asks for the dev server it has to load", async () => {
    const { driver } = driverWith({ [line(ADB.packageInfo)]: DEBUG_PACKAGE });
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow("--dev-server");
  });

  test("says when Metro serves the app outside screenshot mode", async () => {
    const { driver } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [line(ADB.appPid)]: PID,
        [LAUNCH]: LAUNCHER,
        [APP_LOG]: ROUTER(false),
      },
      DEV_SERVER
    );
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow("EXPO_PUBLIC_SCREENSHOT_MODE=1");
  });

  test("asks for Metro's port when the local URL has none", async () => {
    const { driver, ran } = driverWith(
      { [line(ADB.packageInfo)]: DEBUG_PACKAGE },
      "http://localhost"
    );
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow(
      "--dev-server=http://localhost names no port"
    );
    expect(ran()).toEqual([line(ADB.packageInfo)]);
  });

  test("throws when the bundle never loads", async () => {
    const { driver } = driverWith(
      {
        [line(ADB.packageInfo)]: DEBUG_PACKAGE,
        [line(ADB.appPid)]: PID,
        [LAUNCH]: LAUNCHER,
      },
      DEV_SERVER
    );
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow("did not load");
  });
});

describe("waitUntilReady in a release build", () => {
  const RELEASE_LOG = line(ADB.jsLog("4242"));
  const ROUTER_LINE = (on: boolean) =>
    `[screenshot] installScreenshotRouter called, IS_SCREENSHOT_MODE=${on}\n`;

  // A release capture reads readiness from the marker view.
  const TOKEN_VIEW = '<node content-desc="shot-ready-t1" />';

  test("resolves once the view tree shows this capture's token", async () => {
    const { driver, ran } = driverWith({
      [RELEASE_LOG]: `${ROUTER_LINE(true)}${READY_LINE}`,
      [line(ADB.dumpViews)]: (n) => (n < 3 ? "<hierarchy />" : TOKEN_VIEW),
    });
    await driver.waitUntilReady(TARGET, REQUEST, 5_000);
    const PID = line(ADB.appPid);
    const DUMP = line(ADB.dumpViews);
    expect(ran()).toEqual([
      PID,
      line(ADB.packageInfo),
      RELEASE_LOG,
      DUMP,
      PID,
      DUMP,
      PID,
      DUMP,
      RELEASE_LOG,
      line(ADB.demoClock(SHOT_CLOCK)),
    ]);
  });

  test("polls again when the view shows ready before the log has its line", async () => {
    const { driver, ran } = driverWith({
      [RELEASE_LOG]: (n) => (n < 3 ? ROUTER_LINE(true) : `${ROUTER_LINE(true)}${READY_LINE}`),
      [line(ADB.dumpViews)]: TOKEN_VIEW,
    });
    await driver.waitUntilReady(TARGET, REQUEST, 5_000);
    expect(ran().filter((call) => call === line(ADB.dumpViews))).toHaveLength(2);
    expect(ran().at(-1)).toBe(line(ADB.demoClock(SHOT_CLOCK)));
  });

  test.each([
    ["no ready line", "", "its view showed ready, but its log had no ready line"],
    [
      "a clock it cannot read",
      "[screenshot-ready] t1 clock=9:41\n",
      "its log's ready line could not be read",
    ],
  ])("fails, saying why, when the log has %s", async (_, ready, why) => {
    const { driver, ran } = driverWith({
      [RELEASE_LOG]: `${ROUTER_LINE(true)}${ready}`,
      [line(ADB.dumpViews)]: TOKEN_VIEW,
    });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      `after 1000 ms; ${why}`
    );
    expect(ran().some((call) => call.includes("-e command clock"))).toBe(false);
  });

  test("blames only the last read when a line comes after the deadline", async () => {
    const clock = fakeClock();
    const { driver } = driverWith(
      {
        [RELEASE_LOG]: (n) => {
          if (n < 3) return ROUTER_LINE(true);
          clock.advance(5_000);
          return READY_LINE;
        },
        [line(ADB.dumpViews)]: TOKEN_VIEW,
      },
      undefined,
      clock
    );
    const failed = driver.waitUntilReady(TARGET, REQUEST, 1_000).catch((e: Error) => e.message);
    expect(await failed).toBe(
      "qibla (ar, token t1) was not ready on Capture_Emulator after 1000 ms"
    );
  });

  test("does not take the previous capture's token", async () => {
    const { driver } = driverWith({
      [line(ADB.dumpViews)]: '<node content-desc="shot-ready-t0" />',
    });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "qibla (ar, token t1) was not ready on Capture_Emulator after 1000 ms"
    );
  });

  test("does not take a token that only starts with this one", async () => {
    const { driver } = driverWith({
      [line(ADB.dumpViews)]: '<node content-desc="shot-ready-t10" />',
    });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow("token t1");
  });

  test("keeps polling through a failed dump", async () => {
    const { driver } = driverWith({
      [RELEASE_LOG]: READY_LINE,
      [line(ADB.dumpViews)]: (n) => (n < 2 ? new Error("ERROR: null root node") : TOKEN_VIEW),
    });
    await driver.waitUntilReady(TARGET, REQUEST, 5_000);
  });

  const APP_VIEW = `<node text="Dhuhr" package="${ANDROID_PACKAGE_ID}" content-desc="" />`;
  const SPLASH_VIEW = `<node text="" package="${ANDROID_PACKAGE_ID}" content-desc="" />`;
  const FRAME_VIEW = `<node package="${ANDROID_PACKAGE_ID}" content-desc="screenshot-frame" />`;
  const LAUNCH = line(ADB.open(REQUEST.url, BUILD.RELEASE));

  test("names the missing flag when the app shows but its frame never does", async () => {
    const { driver } = driverWith({ [line(ADB.dumpViews)]: APP_VIEW });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "Capture_Emulator runs a release build made without EXPO_PUBLIC_SCREENSHOT_MODE=1"
    );
  });

  test("fails the next shots at once after that, without opening them", async () => {
    const { driver, ran } = driverWith({ [line(ADB.dumpViews)]: APP_VIEW });
    await driver.waitUntilReady(TARGET, REQUEST, 1_000).catch(() => {});
    const first = ran().length;
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow("EXPO_PUBLIC_SCREENSHOT_MODE=1");
    expect(ran().slice(first)).not.toContain(LAUNCH);
  });

  test("keeps the plain timeout once the frame has shown", async () => {
    const { driver } = driverWith({ [line(ADB.dumpViews)]: FRAME_VIEW });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "was not ready on Capture_Emulator after 1000 ms"
    );
  });

  test("keeps the plain timeout when only the splash screen showed", async () => {
    const { driver } = driverWith({ [line(ADB.dumpViews)]: SPLASH_VIEW });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "was not ready on Capture_Emulator after 1000 ms"
    );
  });

  test("names the missing flag at once when the router logs it off", async () => {
    const clock = fakeClock();
    const { driver } = driverWith(
      { [RELEASE_LOG]: ROUTER_LINE(false), [line(ADB.dumpViews)]: SPLASH_VIEW },
      undefined,
      clock
    );
    await expect(driver.waitUntilReady(TARGET, REQUEST, 120_000)).rejects.toThrow(
      "Capture_Emulator runs a release build made without EXPO_PUBLIC_SCREENSHOT_MODE=1: " +
        "its screenshot router logged IS_SCREENSHOT_MODE=false"
    );
    expect(clock.now()).toBe(0);
  });

  test("fails the next shots at once after the router logged it off", async () => {
    const { driver, ran } = driverWith({ [RELEASE_LOG]: ROUTER_LINE(false) });
    await driver.waitUntilReady(TARGET, REQUEST, 120_000).catch(() => {});
    const first = ran().length;
    await expect(driver.open(TARGET, REQUEST)).rejects.toThrow("IS_SCREENSHOT_MODE=false");
    expect(ran().slice(first)).not.toContain(LAUNCH);
  });

  // A dialog in its own window shows app text without the frame.
  test("keeps the plain timeout when the router logged it on", async () => {
    const { driver } = driverWith({
      [RELEASE_LOG]: ROUTER_LINE(true),
      [line(ADB.dumpViews)]: APP_VIEW,
    });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "was not ready on Capture_Emulator after 1000 ms"
    );
  });

  test("reads the router's line until it has shown, then once for the clock", async () => {
    const { driver, ran } = driverWith({
      [RELEASE_LOG]: (n) => (n < 3 ? "" : `${ROUTER_LINE(true)}${READY_LINE}`),
      [line(ADB.dumpViews)]: (n) => (n < 6 ? SPLASH_VIEW : TOKEN_VIEW),
    });
    await driver.waitUntilReady(TARGET, REQUEST, 120_000);
    expect(ran().filter((call) => call === RELEASE_LOG)).toHaveLength(4);
  });

  test("keeps the plain timeout when no dump showed the app", async () => {
    const { driver } = driverWith({ [line(ADB.dumpViews)]: new Error("ERROR: null root node") });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "was not ready on Capture_Emulator after 1000 ms"
    );
  });
});

describe("waitUntilReady within its budget", () => {
  const TOKEN_VIEW = '<node content-desc="shot-ready-t1" />';

  test("does not take a marker that comes back after the deadline", async () => {
    const clock = fakeClock();
    const { driver } = driverWith(
      {
        [line(ADB.dumpViews)]: () => {
          clock.advance(5_000);
          return TOKEN_VIEW;
        },
      },
      undefined,
      clock
    );
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "was not ready on Capture_Emulator after 1000 ms"
    );
  });

  test("takes a marker that comes back within it", async () => {
    const clock = fakeClock();
    const { driver } = driverWith(
      {
        [line(ADB.jsLog("4242"))]: READY_LINE,
        [line(ADB.dumpViews)]: () => {
          clock.advance(900);
          return TOKEN_VIEW;
        },
      },
      undefined,
      clock
    );
    await driver.waitUntilReady(TARGET, REQUEST, 1_000);
  });

  test("gives the clock broadcast only the time the wait has left", async () => {
    const clock = fakeClock();
    const { driver, limits } = driverWith(
      {
        [line(ADB.jsLog("4242"))]: READY_LINE,
        [line(ADB.dumpViews)]: () => {
          clock.advance(900);
          return TOKEN_VIEW;
        },
      },
      undefined,
      clock
    );
    await driver.waitUntilReady(TARGET, REQUEST, 1_000);
    const setClock = limits.find((l) => l.line === line(ADB.demoClock(SHOT_CLOCK)));
    expect(setClock?.timeoutMs).toBe(100);
  });

  test("fails when the clock broadcast ends after the deadline", async () => {
    const clock = fakeClock();
    const { driver } = driverWith(
      {
        [line(ADB.jsLog("4242"))]: READY_LINE,
        [line(ADB.dumpViews)]: TOKEN_VIEW,
        [line(ADB.demoClock(SHOT_CLOCK))]: () => {
          clock.advance(5_000);
          return "";
        },
      },
      undefined,
      clock
    );
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "qibla (ar, token t1) set its status-bar clock after 1000 ms"
    );
  });

  test("gives each read no more time than the wait has left", async () => {
    const { driver, limits } = driverWith({
      [line(ADB.jsLog("4242"))]:
        `[screenshot] installScreenshotRouter called, IS_SCREENSHOT_MODE=true\n${READY_LINE}`,
      [line(ADB.dumpViews)]: (n) => (n < 2 ? "<hierarchy />" : TOKEN_VIEW),
    });
    await driver.waitUntilReady(TARGET, REQUEST, 1_000);
    const reads = limits.filter((l) => l.line !== line(ADB.packageInfo));
    expect(reads.map((l) => l.timeoutMs)).toEqual([1_000, 1_000, 1_000, 500, 500, 500, 500]);
  });
});

describe("waitUntilReady when the app stops", () => {
  test("fails at once when the app's process goes away", async () => {
    const { driver, ran } = driverWith({
      [line(ADB.packageInfo)]: DEBUG_PACKAGE,
      [line(ADB.appPid)]: (n) => (n < 2 ? "4242" : ""),
    });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 60_000)).rejects.toThrow(
      `${ANDROID_PACKAGE_ID} stopped on Capture_Emulator while qibla (ar, token t1) loaded`
    );
    expect(ran().filter((call) => call === line(ADB.appPid))).toHaveLength(2);
  });

  test("waits out a restart, taking no pid while there are two", async () => {
    const { driver, ran } = driverWith({
      [line(ADB.packageInfo)]: DEBUG_PACKAGE,
      [line(ADB.appPid)]: (n) => (n < 2 ? "4242 4343\n" : "4343\n"),
      [line(ADB.jsLog("4343"))]: "[screenshot-ready] t1\n",
    });
    await driver.waitUntilReady(TARGET, REQUEST, 5_000);
    const logReads = ran().filter((call) => call.includes("--pid="));
    expect(logReads.length).toBeGreaterThan(0);
    expect(logReads.every((call) => call === line(ADB.jsLog("4343")))).toBe(true);
  });

  test("says the app had several processes when the wait runs out", async () => {
    const { driver } = driverWith({
      [line(ADB.packageInfo)]: DEBUG_PACKAGE,
      [line(ADB.appPid)]: "4242 4343\n",
    });
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      `after 1000 ms; ${ANDROID_PACKAGE_ID} still had 2 processes`
    );
  });

  test("keeps polling through a failed pid read", async () => {
    const { driver } = driverWith({
      [line(ADB.packageInfo)]: DEBUG_PACKAGE,
      [line(ADB.appPid)]: (n) => (n < 2 ? new Error("adb: device offline") : "4242"),
      [line(ADB.jsLog("4242"))]: "[screenshot-ready] t1\n",
    });
    await driver.waitUntilReady(TARGET, REQUEST, 5_000);
  });
});

describe("waitUntilReady in a development build", () => {
  const LOG = line(ADB.jsLog("4242"));
  const debug = (log: Reply) => driverWith({ [line(ADB.packageInfo)]: DEBUG_PACKAGE, [LOG]: log });

  test("resolves once the app logs this capture's token, with no view dump", async () => {
    const { driver, ran } = debug((n) =>
      n < 3 ? "[screenshot] navigating to /qibla\n" : READY_LINE
    );
    await driver.waitUntilReady(TARGET, REQUEST, 5_000);
    const PID = line(ADB.appPid);
    expect(ran()).toEqual([
      PID,
      line(ADB.packageInfo),
      LOG,
      PID,
      LOG,
      PID,
      LOG,
      line(ADB.demoClock(SHOT_CLOCK)),
    ]);
    expect(line(ADB.demoClock(SHOT_CLOCK))).toContain("-e hhmm 1046");
  });

  test("keeps the pinned clock, warning, for a build that names none", async () => {
    const { driver, ran, warnings } = debug("[screenshot-ready] t1\n");
    await driver.waitUntilReady(TARGET, REQUEST, 5_000);
    expect(ran().at(-1)).toBe(line(ADB.demoClock(PINNED_CLOCK)));
    expect(warnings).toEqual([
      `[capture] qibla (ar, token t1): the app named no clock; the status bar shows ${PINNED_CLOCK}`,
    ]);
  });

  test("fails at once, with the app's reason, when the shot's steps failed", async () => {
    const { driver, ran } = debug(
      "[screenshot] no next prayer\n[screenshot-ready] t1 steps-failed\n"
    );
    await expect(driver.waitUntilReady(TARGET, REQUEST, 60_000)).rejects.toThrow(
      "steps-failed: no next prayer"
    );
    expect(ran().some((call) => call.includes("-e command clock"))).toBe(false);
  });

  test("fails, saying why, when the ready line's clock cannot be read", async () => {
    const { driver, ran } = debug("[screenshot-ready] t1 clock=9:41\n");
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow(
      "after 1000 ms; its log's ready line could not be read"
    );
    expect(ran().some((call) => call.includes("-e command clock"))).toBe(false);
  });

  test("does not take the previous capture's token", async () => {
    const { driver } = debug("[screenshot-ready] t0\n");
    await expect(driver.waitUntilReady(TARGET, REQUEST, 1_000)).rejects.toThrow("token t1");
  });

  test("keeps polling through a failed log read", async () => {
    const { driver } = debug((n) =>
      n < 2 ? new Error("adb: device offline") : "[screenshot-ready] t1\n"
    );
    await driver.waitUntilReady(TARGET, REQUEST, 5_000);
  });
});

describe("screenshot", () => {
  test("does not write a PNG cut short", async () => {
    const { driver, written } = driverWith({
      [line(ADB.screencap)]: PNG.subarray(0, 24).toString("latin1"),
    });
    await expect(driver.screenshot(TARGET, "/out/qibla.png")).rejects.toThrow("not a complete PNG");
    expect(written).toEqual([]);
  });

  test("writes the PNG the device returns", async () => {
    const { driver, written } = driverWith({
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(written).toEqual([{ path: "/out/qibla.png", bytes: PNG }]);
  });

  test("throws instead of writing an adb error as an image", async () => {
    const { driver, written } = driverWith({ [line(ADB.screencap)]: "error: device offline" });
    await expect(driver.screenshot(TARGET, "/out/qibla.png")).rejects.toThrow("not a PNG");
    expect(written).toEqual([]);
  });

  const ANR = `  Window #0 Window{5c u0 Application Not Responding: ${ANDROID_PACKAGE_ID}}:`;
  const ANR_ERROR = `an "isn't responding" (ANR) dialog for ${ANDROID_PACKAGE_ID} covers the screen on Capture_Emulator; no still saved`;

  test("checks the screen before and after the capture", async () => {
    const { driver, ran } = driverWith({ [line(ADB.screencap)]: PNG.toString("latin1") });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(ran()).toEqual([
      line(ADB.visibleWindows),
      line(ADB.dumpViews),
      line(ADB.screencap),
      line(ADB.visibleWindows),
      line(ADB.dumpViews),
    ]);
  });

  const SHEET_VIEW = `<hierarchy><node resource-id="${E2E_ID.CRASH_REPORT_PROMPT}" package="${ANDROID_PACKAGE_ID}" /></hierarchy>`;

  test("saves nothing while the app's crash report sheet is up", async () => {
    const { driver, ran, written } = driverWith({
      [line(ADB.dumpViews)]: SHEET_VIEW,
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await expect(driver.screenshot(TARGET, "/out/qibla.png")).rejects.toThrow(
      "the app's crash report sheet covers the screen on Capture_Emulator; no still saved"
    );
    expect(ran()).not.toContain(line(ADB.screencap));
    expect(written).toEqual([]);
  });

  test("drops a capture the crash report sheet came up during", async () => {
    const { driver, written } = driverWith({
      [line(ADB.dumpViews)]: (n) => (n < 2 ? "" : SHEET_VIEW),
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await expect(driver.screenshot(TARGET, "/out/qibla.png")).rejects.toThrow(
      "the app's crash report sheet covers the screen on Capture_Emulator; no still saved"
    );
    expect(written).toEqual([]);
  });

  const IDLE_ERROR = new Error("ERROR: could not get idle state.");
  const NULL_ROOT = "ERROR: null root node returned by UiTestAutomationBridge.\n";

  test("warns once per failed sheet check, naming the device and the error", async () => {
    const { driver, written, warnings } = driverWith({
      [line(ADB.dumpViews)]: IDLE_ERROR,
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(written).toHaveLength(1);
    expect(warnings).toEqual([
      "[capture] Capture_Emulator: no view dump for the crash report sheet check (ERROR: could not get idle state.); the capture goes on unchecked",
      "[capture] Capture_Emulator: no view dump for the crash report sheet check (ERROR: could not get idle state.); the capture goes on unchecked",
    ]);
  });

  test("counts a dump that printed an error instead of views as failed", async () => {
    const { driver, written, warnings } = driverWith({
      [line(ADB.dumpViews)]: NULL_ROOT,
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(written).toHaveLength(1);
    expect(warnings[0]).toBe(
      "[capture] Capture_Emulator: no view dump for the crash report sheet check (ERROR: null root node returned by UiTestAutomationBridge.); the capture goes on unchecked"
    );
  });

  test("keeps every line of the dump's error, on one line", async () => {
    const { driver, warnings } = driverWith({
      [line(ADB.dumpViews)]: (n) =>
        n === 1
          ? "ERROR: could not get idle state.\nat UiDevice.waitForIdle\n"
          : new Error("adb shell failed: line one\n  line two"),
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(warnings).toEqual([
      "[capture] Capture_Emulator: no view dump for the crash report sheet check (ERROR: could not get idle state. / at UiDevice.waitForIdle); the capture goes on unchecked",
      "[capture] Capture_Emulator: no view dump for the crash report sheet check (adb shell failed: line one / line two); the capture goes on unchecked",
    ]);
  });

  test("keeps only the first three lines of a long dump error", async () => {
    const { driver, warnings } = driverWith({
      [line(ADB.dumpViews)]: new Error("one\ntwo\nthree\nfour\nfive"),
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(warnings[0]).toContain("sheet check (one / two / three)");
  });

  test("names a reason when the dump fails with no message", async () => {
    const { driver, warnings } = driverWith({
      [line(ADB.dumpViews)]: new Error(""),
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(warnings[0]).toContain("sheet check (the dump failed)");
  });

  test("names a reason when the dump printed nothing", async () => {
    const { driver, warnings } = driverWith({
      [line(ADB.dumpViews)]: "  \n",
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(warnings[0]).toBe(
      "[capture] Capture_Emulator: no view dump for the crash report sheet check (the dump printed nothing); the capture goes on unchecked"
    );
  });

  test("says at the end of the run how many sheet checks had no dump", async () => {
    const { driver, warnings } = driverWith({
      [line(ADB.dumpViews)]: (n) =>
        n === 2 ? SHEET_VIEW.replace(E2E_ID.CRASH_REPORT_PROMPT, "x") : IDLE_ERROR,
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    await driver.screenshot(TARGET, "/out/today.png");
    await driver.restore(TARGET);
    expect(warnings.at(-1)).toBe(
      "[capture] Capture_Emulator: 3 of 4 crash report sheet checks had no view dump; those checks could not look for the sheet"
    );
  });

  test("says nothing at the end of the run when every sheet check had a dump", async () => {
    const { driver, warnings } = driverWith({
      [line(ADB.dumpViews)]: "<hierarchy></hierarchy>",
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    await driver.restore(TARGET);
    expect(warnings).toEqual([]);
  });

  test("takes the still when the dump fails", async () => {
    const { driver, written } = driverWith({
      [line(ADB.dumpViews)]: new Error("ERROR: null root node"),
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await driver.screenshot(TARGET, "/out/qibla.png");
    expect(written).toEqual([{ path: "/out/qibla.png", bytes: PNG }]);
  });

  test("saves nothing while an ANR dialog is up", async () => {
    const { driver, ran, written } = driverWith({
      [line(ADB.visibleWindows)]: ANR,
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await expect(driver.screenshot(TARGET, "/out/qibla.png")).rejects.toThrow(ANR_ERROR);
    expect(ran()).not.toContain(line(ADB.screencap));
    expect(written).toEqual([]);
  });

  test("saves nothing while a crash dialog is up", async () => {
    const { driver, written } = driverWith({
      [line(ADB.visibleWindows)]:
        `  Window #0 Window{7d u0 Application Error: ${ANDROID_PACKAGE_ID}}:`,
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await expect(driver.screenshot(TARGET, "/out/qibla.png")).rejects.toThrow(
      `a crash dialog for ${ANDROID_PACKAGE_ID} covers the screen on Capture_Emulator; no still saved`
    );
    expect(written).toEqual([]);
  });

  test("drops a capture an ANR dialog came up during", async () => {
    const { driver, written } = driverWith({
      [line(ADB.visibleWindows)]: (n) => (n < 2 ? "" : ANR),
      [line(ADB.screencap)]: PNG.toString("latin1"),
    });
    await expect(driver.screenshot(TARGET, "/out/qibla.png")).rejects.toThrow(ANR_ERROR);
    expect(written).toEqual([]);
  });
});

describe("the adb runner", () => {
  type Call = { args: readonly string[]; options: { timeout?: number; killSignal?: unknown } };

  const execThat = (result: { killed?: boolean; out?: string }) => {
    const calls: Call[] = [];
    const exec: ExecFile = (_file, args, options, callback) => {
      calls.push({ args, options });
      const out = Buffer.from(result.out ?? "");
      if (result.killed === undefined) return callback(null, out, Buffer.alloc(0));
      const error = Object.assign(new Error("Command failed"), { killed: result.killed });
      callback(error, out, Buffer.from(result.killed ? "" : "error: device offline"));
    };
    return { adb: createAdb(exec), calls };
  };

  test("gives every call a timeout and a kill signal", async () => {
    const { adb, calls } = execThat({ out: "4242" });
    await adb.run("emulator-5554", ADB.appPid);
    await adb.bytes("emulator-5554", ADB.screencap);
    await adb.bytes("emulator-5554", ADB.dumpViews);
    expect(calls.map((c) => [c.options.timeout, c.options.killSignal])).toEqual([
      [30_000, "SIGKILL"],
      [30_000, "SIGKILL"],
      [90_000, "SIGKILL"],
    ]);
  });

  test("caps a call at the time it is given, below its own limit", async () => {
    const { adb, calls } = execThat({ out: "" });
    await adb.bytes("emulator-5554", ADB.dumpViews, { timeoutMs: 1_000 });
    await adb.bytes("emulator-5554", ADB.dumpViews, { timeoutMs: 200_000 });
    expect(calls.map((c) => c.options.timeout)).toEqual([1_000, 90_000]);
  });

  test("says a killed call timed out", async () => {
    const { adb } = execThat({ killed: true });
    await expect(adb.bytes("emulator-5554", ADB.screencap)).rejects.toThrow(
      "adb exec-out screencap -p on emulator-5554 timed out after 30000 ms"
    );
  });

  test("passes adb's own error through", async () => {
    const { adb } = execThat({ killed: false });
    await expect(adb.run("emulator-5554", ADB.appPid)).rejects.toThrow("error: device offline");
  });
});

describe("writtenPort", () => {
  test("reads the port as written", () => {
    expect(writtenPort("http://localhost:8097")).toBe(8097);
  });

  test("keeps a port equal to the scheme's default, which URL drops", () => {
    expect(writtenPort("http://localhost:80")).toBe(80);
    expect(writtenPort("https://127.0.0.1:443/")).toBe(443);
  });

  test("refuses a port adb cannot use", () => {
    for (const port of ["0", "65536", "99999999999999999999"]) {
      expect(() => writtenPort(`http://localhost:${port}`)).toThrow("1 to 65535");
    }
    expect(writtenPort("http://localhost:1")).toBe(1);
    expect(writtenPort("http://localhost:65535")).toBe(65535);
  });

  test("asks for a port when none is written", () => {
    expect(() => writtenPort("http://localhost")).toThrow(
      "--dev-server=http://localhost names no port: adb reverse needs Metro's"
    );
    expect(() => writtenPort("http://localhost/x:8081")).toThrow("names no port");
  });
});
