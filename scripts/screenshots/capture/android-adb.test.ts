import { describe, expect, test } from "bun:test";
import { ANDROID_PACKAGE_ID, APP_SCHEME, DEV_LAUNCHER_SCHEME } from "@/constants/App";
import {
  ADB,
  BUILD,
  DIALOG,
  NIGHT,
  devLaunchUrl,
  hasUnreadableReadyLine,
  readyLineOf,
  stepsFailedOf,
  hasReadyView,
  ADB_TIMEOUT_MS,
  adbTimeoutMs,
  showsApp,
  systemDialog,
  parseRouterMode,
  parseAppLocales,
  parseDemoAllowed,
  parseLaunch,
  parseBuildKind,
  parseNightMode,
  pngSize,
  reverseTarget,
  shellQuote,
} from "./android-adb.ts";
import { completePng } from "./png-fixture.ts";

describe("shellQuote", () => {
  test("keeps the device shell from splitting a link at its ampersands", () => {
    expect(shellQuote(`${APP_SCHEME}://screenshot/qibla?locale=ar&seed=x`)).toBe(
      `'${APP_SCHEME}://screenshot/qibla?locale=ar&seed=x'`
    );
  });

  test("escapes a single quote inside the value", () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
  });

  test("passes an empty value as an empty argument", () => {
    expect(shellQuote("")).toBe("''");
  });
});

describe("ADB commands", () => {
  test("in a release build, stops the app, then opens the link in it alone", () => {
    expect(ADB.open(`${APP_SCHEME}://screenshot/umrah?locale=en&seed=s`, BUILD.RELEASE)).toEqual([
      "shell",
      "am",
      "start",
      "-S",
      "-W",
      "-a",
      "android.intent.action.VIEW",
      "-d",
      `'${APP_SCHEME}://screenshot/umrah?locale=en&seed=s'`,
      "-p",
      ANDROID_PACKAGE_ID,
    ]);
  });

  // A development build's launcher would take a cold link, so the link goes
  // to the app that is already running.
  test("in a development build, opens the link in the running app", () => {
    expect(ADB.open(`${APP_SCHEME}://screenshot/umrah?locale=en&seed=s`, BUILD.DEBUG)).toEqual([
      "shell",
      "am",
      "start",
      "-W",
      "-a",
      "android.intent.action.VIEW",
      "-d",
      `'${APP_SCHEME}://screenshot/umrah?locale=en&seed=s'`,
      "-p",
      ANDROID_PACKAGE_ID,
    ]);
  });

  test("lets the device reach a dev server on this machine's port", () => {
    expect(ADB.reverse(8097)).toEqual(["reverse", "tcp:8097", "tcp:8097"]);
    expect(ADB.reverseList).toEqual(["reverse", "--list"]);
    expect(ADB.reverseRemove(8097)).toEqual(["reverse", "--remove", "tcp:8097"]);
  });

  test("sets the app's own language, leaving the device's alone", () => {
    expect(ADB.setAppLocales("ar")).toEqual([
      "shell",
      "cmd",
      "locale",
      "set-app-locales",
      ANDROID_PACKAGE_ID,
      "--user",
      "0",
      "--locales",
      "'ar'",
    ]);
  });

  test("clears the app's own language by naming no list", () => {
    expect(ADB.setAppLocales("")).not.toContain("--locales");
  });

  test("captures the screen as PNG bytes", () => {
    expect(ADB.screencap).toEqual(["exec-out", "screencap", "-p"]);
  });
});

describe("parseNightMode", () => {
  test("reads each mode uimode reports", () => {
    expect(parseNightMode("Night mode: yes\n")).toBe(NIGHT.YES);
    expect(parseNightMode("Night mode: no")).toBe(NIGHT.NO);
    expect(parseNightMode("Night mode: auto")).toBe(NIGHT.AUTO);
  });

  test("names a mode it cannot put back", () => {
    expect(() => parseNightMode("Night mode: custom_bedtime")).toThrow("custom_bedtime");
  });
});

describe("parseAppLocales", () => {
  test("reads the app's languages", () => {
    expect(parseAppLocales(`Locales for ${ANDROID_PACKAGE_ID} for user 0 are [ar,en-US]\n`)).toBe(
      "ar,en-US"
    );
  });

  test("reads no language as an empty list", () => {
    expect(parseAppLocales(`Locales for ${ANDROID_PACKAGE_ID} for user 0 are []`)).toBe("");
  });

  test("throws on output it does not know", () => {
    expect(() => parseAppLocales("Unknown command")).toThrow("Unknown command");
  });
});

describe("parseDemoAllowed", () => {
  test("reads an unset setting as null, to delete it again on restore", () => {
    expect(parseDemoAllowed("null\n")).toBeNull();
    expect(parseDemoAllowed("1")).toBe("1");
  });
});

describe("parseLaunch", () => {
  // AOSP's am prints no Activity line when the app's running activity takes
  // the link; -p already limits the link to this app.
  test("accepts a link handed to the app's running activity", () => {
    const out =
      `Starting: Intent { act=android.intent.action.VIEW pkg=${ANDROID_PACKAGE_ID} }\n` +
      "Warning: Activity not started, intent has been delivered to currently running " +
      "top-most instance.\nStatus: ok\nLaunchState: UNKNOWN (0)\nComplete\n";
    expect(parseLaunch(out).state).toBe("UNKNOWN");
  });

  const ok = [
    `Starting: Intent { act=android.intent.action.VIEW dat=${APP_SCHEME}://screenshot/... pkg=${ANDROID_PACKAGE_ID} }`,
    "Status: ok",
    "LaunchState: COLD",
    `Activity: ${ANDROID_PACKAGE_ID}/.MainActivity`,
    "TotalTime: 812",
    "WaitTime: 815",
    "Complete",
  ].join("\n");

  test("reads the launch state and time of a cold start", () => {
    expect(parseLaunch(ok)).toEqual({ state: "COLD", totalMs: 812 });
  });

  test("throws when the intent reached no activity", () => {
    expect(() => parseLaunch("Error: Activity not started, unable to resolve Intent")).toThrow(
      "unable to resolve"
    );
  });

  test("throws when another app took the link", () => {
    const chooser = ok.replace(
      `${ANDROID_PACKAGE_ID}/.MainActivity`,
      "android/com.android.internal.app.ResolverActivity"
    );
    expect(() => parseLaunch(chooser)).toThrow("ResolverActivity");
  });
});

describe("jsLog", () => {
  test("dumps the app's JavaScript log as bare messages", () => {
    expect(ADB.jsLog()).toEqual(["shell", "logcat", "-d", "-v", "raw", "-s", "ReactNativeJS"]);
  });

  test("keeps to one process when given its pid", () => {
    expect(ADB.jsLog("4242")).toEqual([
      "shell",
      "logcat",
      "-d",
      "-v",
      "raw",
      "--pid=4242",
      "-s",
      "ReactNativeJS",
    ]);
  });
});

describe("stepsFailedOf", () => {
  const log = (...lines: string[]) => ["--------- beginning of main", ...lines, ""].join("\n");

  test("names what the app logged before the shot's failed line", () => {
    const failed = log(
      "[screenshot] karachi-day: Today names isha next",
      "[screenshot-ready] t1 steps-failed"
    );
    expect(stepsFailedOf(failed, "t1")).toBe("karachi-day: Today names isha next");
  });

  test("names the stage when the app logged no message", () => {
    expect(stepsFailedOf(log("[screenshot-ready] t1 steps-failed"), "t1")).toBe(
      "the app logged no reason"
    );
  });

  test("ignores another token's failure and a ready line", () => {
    expect(stepsFailedOf(log("[screenshot-ready] t0 steps-failed"), "t1")).toBeUndefined();
    expect(stepsFailedOf(log("[screenshot-ready] t1"), "t1")).toBeUndefined();
  });
});

describe("readyLineOf", () => {
  const log = (...lines: string[]) => ["--------- beginning of main", ...lines, ""].join("\n");

  test("finds the shot's ready line", () => {
    expect(readyLineOf(log("[screenshot-ready] t1"), "t1")).toEqual({
      token: "t1",
      stage: "ready",
    });
  });

  test("ignores a token that only starts the same", () => {
    expect(readyLineOf(log("[screenshot-ready] t10"), "t1")).toBeUndefined();
  });

  test("ignores a film's later stage", () => {
    expect(readyLineOf(log("[screenshot-ready] t1 steps-done"), "t1")).toBeUndefined();
  });

  test("reads a line Windows-style endings left a carriage return on", () => {
    expect(readyLineOf("[screenshot-ready] t1\r\n", "t1")?.token).toBe("t1");
  });

  test("finds a ready line that names the shot's clock", () => {
    const SHOT_CLOCK = "10:46";
    expect(readyLineOf(log(`[screenshot-ready] t1 clock=${SHOT_CLOCK}`), "t1")?.clock).toBe(
      SHOT_CLOCK
    );
  });
});

describe("hasUnreadableReadyLine", () => {
  test("finds this token's line with a clock it cannot read", () => {
    expect(hasUnreadableReadyLine("[screenshot-ready] t1 clock=9:41\n", "t1")).toBe(true);
  });

  test.each([
    ["a readable ready line", "[screenshot-ready] t1 clock=09:41\n"],
    ["a film's later stage", "[screenshot-ready] t1 steps-done clock=09:41\n"],
    ["another token's line", "[screenshot-ready] t10 clock=9:41\n"],
  ])("ignores %s", (_, line) => {
    expect(hasUnreadableReadyLine(line, "t1")).toBe(false);
  });
});

describe("parseRouterMode", () => {
  const line = (on: boolean) =>
    `[screenshot] installScreenshotRouter called, IS_SCREENSHOT_MODE=${on}`;

  test("reads whether the router runs in screenshot mode", () => {
    expect(parseRouterMode(line(true))).toBe(true);
    expect(parseRouterMode(line(false))).toBe(false);
  });

  test("reads no router line as not started yet", () => {
    expect(parseRouterMode('Running "main" with {}')).toBeUndefined();
  });
});

describe("hasReadyView", () => {
  const dump = (desc: string) =>
    `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0"><node index="0" text="" resource-id="" content-desc="${desc}" bounds="[0,1200][11,1211]" /></hierarchy>`;

  test("finds a view by its accessibility label", () => {
    expect(hasReadyView(dump("shot-ready-qibla-ar"), ["shot-ready-qibla-ar"])).toBe(true);
  });

  test("ignores an id that only starts the same", () => {
    expect(hasReadyView(dump("shot-ready-qibla-ar"), ["shot-ready-qibla"])).toBe(false);
  });

  test("finds a view by its resource id", () => {
    const xml = '<node resource-id="shot-ready-t9" content-desc="" />';
    expect(hasReadyView(xml, ["shot-ready-t9"])).toBe(true);
  });
});

describe("systemDialog", () => {
  // Shaped on AOSP's dumpWindowsNoHeader and WindowState.toString.
  const windows = (...titles: string[]) =>
    [
      "WINDOW MANAGER WINDOWS (dumpsys window windows)",
      ...titles.map(
        (title, i) => `  Window #${i} Window{${(0x1a2b3c + i).toString(16)} u0 ${title}}:`
      ),
      "    mDisplayId=0 rootTaskId=1 mSession=Session{3f1 1234:u0a10190} mClient=android.os.BinderProxy@9e",
    ].join("\n");
  const APP_WINDOW = `${ANDROID_PACKAGE_ID}/${ANDROID_PACKAGE_ID}.MainActivity`;

  test("names the app an ANR dialog is up for", () => {
    const dump = windows(`Application Not Responding: ${ANDROID_PACKAGE_ID}`, APP_WINDOW);
    expect(systemDialog(dump)).toEqual({ kind: DIALOG.ANR, process: `${ANDROID_PACKAGE_ID}` });
  });

  test("names the app a crash dialog is up for", () => {
    const dump = windows(`Application Error: ${ANDROID_PACKAGE_ID}`, APP_WINDOW);
    expect(systemDialog(dump)).toEqual({ kind: DIALOG.CRASH, process: `${ANDROID_PACKAGE_ID}` });
  });

  test("names any other process's dialog, which spoils the still too", () => {
    expect(systemDialog(windows("Application Not Responding: com.android.systemui"))).toEqual({
      kind: DIALOG.ANR,
      process: "com.android.systemui",
    });
  });

  test("reads the title from any layout of the window token", () => {
    for (const token of [
      `Window{5c u0 Application Error: ${ANDROID_PACKAGE_ID} EXITING}`,
      `Window{5c Application Error: ${ANDROID_PACKAGE_ID}}`,
      `Window{5c u10 Application Error: ${ANDROID_PACKAGE_ID}:remote}`,
    ]) {
      expect(systemDialog(`  Window #0 ${token}:`)?.kind).toBe(DIALOG.CRASH);
    }
  });

  test("ignores the titles outside a window token", () => {
    expect(systemDialog(`  mTitle=Application Error: ${ANDROID_PACKAGE_ID}`)).toBeUndefined();
  });

  test("finds nothing on a screen with only the app", () => {
    expect(systemDialog(windows("StatusBar", APP_WINDOW, "NavigationBar0"))).toBeUndefined();
  });

  test("finds nothing in an empty dump", () => {
    expect(systemDialog("")).toBeUndefined();
  });
});

describe("showsApp", () => {
  test("finds text in a view of the app's package", () => {
    expect(showsApp(`<node text="Dhuhr" package="${ANDROID_PACKAGE_ID}" content-desc="" />`)).toBe(
      true
    );
  });

  test("finds a label in a view of the app's package", () => {
    expect(showsApp(`<node text="" package="${ANDROID_PACKAGE_ID}" content-desc="Qibla" />`)).toBe(
      true
    );
  });

  // The splash screen is the app's window with no text or label in it.
  test("does not count the splash screen", () => {
    const splash =
      `<node text="" resource-id="" package="${ANDROID_PACKAGE_ID}" content-desc="" />` +
      `<node text="" resource-id="${ANDROID_PACKAGE_ID}:id/action_bar_root"` +
      ` package="${ANDROID_PACKAGE_ID}" content-desc="" />`;
    expect(showsApp(splash)).toBe(false);
  });

  test("does not count another package's text", () => {
    expect(showsApp('<node text="12:04" package="com.android.systemui" content-desc="" />')).toBe(
      false
    );
  });

  test("ignores the launcher's views", () => {
    expect(showsApp('<node package="com.google.android.apps.nexuslauncher" />')).toBe(false);
  });
});

describe("adbTimeoutMs", () => {
  test("gives a view dump longer than other calls", () => {
    expect(adbTimeoutMs(ADB.dumpViews)).toBeGreaterThan(ADB_TIMEOUT_MS);
  });

  test("gives a launch longer than other calls", () => {
    expect(adbTimeoutMs(ADB.open(`${APP_SCHEME}://x`, BUILD.RELEASE))).toBeGreaterThan(
      ADB_TIMEOUT_MS
    );
  });

  test("gives the rest the plain limit", () => {
    expect(adbTimeoutMs(ADB.screencap)).toBe(ADB_TIMEOUT_MS);
    expect(adbTimeoutMs(ADB.appPid)).toBe(ADB_TIMEOUT_MS);
  });
});

describe("pngSize", () => {
  const png = completePng(1080, 2424);

  test("reads the width and height of a complete PNG", () => {
    expect(pngSize(png)).toEqual({ width: 1080, height: 2424 });
  });

  test("throws on a PNG cut short", () => {
    for (const cut of [24, 33, png.length - 1]) {
      expect(() => pngSize(png.subarray(0, cut))).toThrow("not a complete PNG");
    }
  });

  test("throws on a chunk whose checksum does not match", () => {
    const damaged = Buffer.from(png);
    damaged[60] ^= 0xff;
    expect(() => pngSize(damaged)).toThrow("not a complete PNG");
  });

  test("throws on bytes after the end chunk", () => {
    expect(() => pngSize(Buffer.concat([png, Buffer.from("\n")]))).toThrow("not a complete PNG");
  });

  test("throws on bytes that are not a PNG", () => {
    expect(() => pngSize(Buffer.from("error: no devices/emulators found"))).toThrow("not a PNG");
  });
});

describe("reverseTarget", () => {
  // adb_listeners.cpp format_listeners: "(reverse) <device> <host>".
  const LIST = "(reverse) tcp:8081 tcp:8097\n(reverse) tcp:9000 tcp:9000\n";

  test("reads where the device sends a port", () => {
    expect(reverseTarget(LIST, 8081)).toBe("tcp:8097");
    expect(reverseTarget(LIST, 9000)).toBe("tcp:9000");
  });

  test("gives undefined for a port the device does not send", () => {
    expect(reverseTarget(LIST, 8097)).toBeUndefined();
    expect(reverseTarget("", 8081)).toBeUndefined();
  });
});

describe("devLaunchUrl", () => {
  test("loads the dev server with the launcher's automation flags", () => {
    expect(devLaunchUrl("http://localhost:8097")).toBe(
      `${DEV_LAUNCHER_SCHEME}://?__expo_url=http%3A%2F%2Flocalhost%3A8097` +
        "&__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1"
    );
  });
});

describe("parseBuildKind", () => {
  const dump = (flags: string) =>
    `Packages:\n  Package [${ANDROID_PACKAGE_ID}] (1a2b):\n    flags=[ ${flags} ]\n` +
    `    pkgFlags=[ ${flags} ]\n`;

  test("reads a debuggable package as a development build", () => {
    expect(parseBuildKind(dump("DEBUGGABLE HAS_CODE ALLOW_CLEAR_USER_DATA"))).toBe(BUILD.DEBUG);
  });

  test("reads any other package as a release build", () => {
    expect(parseBuildKind(dump("HAS_CODE ALLOW_CLEAR_USER_DATA"))).toBe(BUILD.RELEASE);
  });

  test("throws when the app is not installed", () => {
    expect(() => parseBuildKind(`Unable to find package: ${ANDROID_PACKAGE_ID}\n`)).toThrow(
      "is not installed"
    );
  });
});
