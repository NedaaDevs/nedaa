// Captures Nedaa's iOS home-screen widgets on a simulator, one at a time.
// Flags: --device, --on, --themes, --only (widget or shot ids), --dev-server.
import { SCREENSHOT_SCENARIO } from "@/constants/Screenshot";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { AppLocale } from "@/enums/app";
import { createIosDriver } from "./capture/ios.ts";
import { scenarioRequest } from "./capture/request.ts";
import { DEFAULT_DEVICE, devicesFor, PLATFORM, resolveDevice } from "./devices.ts";
import { THEMES, type Theme } from "./locales.ts";
import { pickList, splitList } from "./cli.ts";
import { restoreOnExit } from "./capture/exit.ts";
import { captureInto } from "./maestro-output.ts";
import { findTargets } from "./targets.ts";
import { IOS_HOME_WIDGETS, pickWidgets, widgetFile, widgetShots } from "./widgets.ts";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const RAW_DIR = path.resolve(SCRIPT_DIR, "..", "..", "tmp", "screenshots-raw");
const FLOW = path.join(SCRIPT_DIR, "flows", "widget.ios.yaml");
const READY_TIMEOUT_MS = 120_000;
const THEME_LIGHT: Theme = "light";

const { values } = parseArgs({
  options: {
    device: { type: "string", default: DEFAULT_DEVICE[PLATFORM.IOS] },
    on: { type: "string" },
    themes: { type: "string" },
    only: { type: "string" },
    "dev-server": { type: "string", default: "http://localhost:8081" },
  },
});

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

// Widgets count down from the real clock, so the status bar shows it too.
const showRealClock = (udid: string) => {
  shQuiet("xcrun", ["simctl", "status_bar", udid, "clear"]);
  shQuiet("xcrun", [
    ...["simctl", "status_bar", udid, "override", "--batteryState", "discharging"],
    ...["--batteryLevel", "100", "--wifiBars", "3"],
    ...["--cellularMode", "active", "--cellularBars", "4"],
  ]);
};

const main = async () => {
  const shots = pickWidgets(widgetShots(IOS_HOME_WIDGETS), splitList(values.only ?? ""));
  const themes = pickList("themes", values.themes, THEMES, [THEME_LIGHT]);
  const { id: device, target } = resolveDevice({
    query: values.device,
    on: values.on,
    targets: findTargets(PLATFORM.IOS),
    registry: devicesFor(PLATFORM.IOS),
  });
  const driver = createIosDriver(undefined, { devServer: values["dev-server"] });
  const finish = restoreOnExit(() => driver.restore(target));
  // Springboard's labels, which the flow taps, are English; so are the titles.
  const locale = AppLocale.EN;
  try {
    for (const theme of themes) {
      await driver.prepare(target, { locale, theme });
      // The app loads today's times into the database the widgets read.
      const request = scenarioRequest(
        { screen: "prayer-times", seed: "makkah-dhuhr-1h33m", scenario: SCREENSHOT_SCENARIO.TODAY },
        { locale, theme }
      );
      await driver.open(target, request);
      await driver.waitUntilReady(target, request, READY_TIMEOUT_MS);
      showRealClock(target.serial);
      for (const shot of shots) {
        const out = path.join(RAW_DIR, widgetFile(shot, { locale, theme, device }));
        const env = { PAGE: shot.page, TITLE: shot.title, SIZE: shot.size };
        captureInto(out, (scratch, stem) =>
          shQuiet("maestro", [
            ...["--device", target.serial, "test", "--test-output-dir", scratch],
            ...Object.entries({ ...env, OUT_PATH: stem }).flatMap(([k, v]) => ["-e", `${k}=${v}`]),
            FLOW,
          ])
        );
        console.log(`[widgets] ${path.relative(RAW_DIR, out)}`);
      }
    }
  } finally {
    await finish();
  }
};

await main();
