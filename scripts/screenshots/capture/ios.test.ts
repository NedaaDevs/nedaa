import { describe, expect, test } from "bun:test";
import { APP_SCHEME } from "@/constants/App";
import { SCREENSHOT_LAUNCH_ARGUMENT, SCREENSHOT_READY_FILE } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { PLATFORM, type Target } from "../devices.ts";
import { pinnedStatusBarArgs } from "../status-bar.ts";
import type { CaptureRequest } from "./driver.ts";
import { createIosDriver, type IosIo } from "./ios.ts";

const UDID = "U1";
const CONTAINER = "/data/app";
const READY = `${CONTAINER}/Documents/${SCREENSHOT_READY_FILE}`;
const target: Target = {
  platform: PLATFORM.IOS,
  serial: UDID,
  name: "store-captures-2",
  model: "iPhone-17-Pro-Max",
  running: true,
};
const request: CaptureRequest = {
  screen: "qibla",
  locale: AppLocale.UR,
  theme: "dark",
  seed: "s",
  token: "t-1",
  url: `${APP_SCHEME}://screenshot/qibla?shot=t-1`,
  steps: [],
};
const film: CaptureRequest = { ...request, id: "page-turn", steps: [{ do: "next-page" }] };

// A fake device: records each command, serves files, and moves a clock.
const fakeIo = (files: Record<string, string> = {}, appearance = "light") => {
  const calls: string[][] = [];
  const warnings: string[] = [];
  // Passed as the driver's warn, so a test can read what it reported.
  const warn = (message: string) => void warnings.push(message);
  let clock = 0;
  const io: IosIo = {
    exec: async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (args.includes("get_app_container")) return `${CONTAINER}\n`;
      if (args.at(-1) === "appearance") return `${appearance}\n`;
      return "";
    },
    readText: (file) => files[file] ?? null,
    record: async (args) => {
      calls.push(["xcrun", ...args]);
      return {
        stop: async () => {
          calls.push(["stop"]);
        },
      };
    },
    remove: (file) => {
      delete files[file];
    },
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
  };
  return { io, calls, files, warn, warnings };
};

describe("iOS driver", () => {
  test("starts the app cold in the request's language, with the shot as an argument", async () => {
    const { io, calls } = fakeIo();
    await createIosDriver(io).open(target, request);
    expect(calls.at(-1)).toEqual([
      "xcrun",
      "simctl",
      "launch",
      "--terminate-running-process",
      UDID,
      "dev.nedaa.app",
      "-AppleLanguages",
      "(ur)",
      "-AppleLocale",
      "ur_PK",
      `-${SCREENSHOT_LAUNCH_ARGUMENT}`,
      request.url,
    ]);
  });

  test("points a development build at its dev server", async () => {
    const { io, calls } = fakeIo();
    await createIosDriver(io, { devServer: "http://localhost:8081" }).open(target, request);
    expect(calls.at(-1)?.slice(-2)).toEqual([
      "--initialUrl",
      "http://localhost:8081/?__expo_disable_onboarding=1&__expo_disable_fab=1" +
        "&__expo_disable_auto_launch=1",
    ]);
  });

  test("clears the last capture's ready file before it opens", async () => {
    const { io, files } = fakeIo({ [READY]: '{"token":"old"}' });
    await createIosDriver(io).open(target, request);
    expect(files[READY]).toBeUndefined();
  });

  test("waits past another capture's token for its own", async () => {
    const { io, files, warn } = fakeIo({ [READY]: '{"token":"old"}' });
    const driver = createIosDriver(io, { warn });
    const waiting = driver.waitUntilReady(target, request, 10_000);
    files[READY] = JSON.stringify({ token: "t-1", screen: "qibla", locale: "ur" });
    await expect(waiting).resolves.toBeUndefined();
  });

  test("sets the status bar to the clock the shot shows", async () => {
    const { io, calls, warn, warnings } = fakeIo({
      [READY]: JSON.stringify({ token: "t-1", clock: "17:10" }),
    });
    await createIosDriver(io, { warn }).waitUntilReady(target, request, 1_000);
    expect(warnings).toEqual([]);
    expect(calls.at(-1)).toEqual([
      "xcrun",
      "simctl",
      "status_bar",
      UDID,
      "override",
      "--time",
      "5:10",
    ]);
  });

  // A run mixes shots; one with no clock must not keep the last shot's.
  test("puts the status bar back to 9:41 when the shot names no clock", async () => {
    const { io, calls, warn, warnings } = fakeIo({ [READY]: JSON.stringify({ token: "t-1" }) });
    await createIosDriver(io, { warn }).waitUntilReady(target, request, 1_000);
    expect(warnings).toEqual([
      "[capture] qibla/ur/dark: the app named no clock; the status bar shows 09:41",
    ]);
    expect(calls.at(-1)).toEqual([
      "xcrun",
      "simctl",
      "status_bar",
      UDID,
      "override",
      "--time",
      "9:41",
    ]);
  });

  test.each([
    ["garbage", '"garbage"'],
    [17, "17"],
    ["24:00", '"24:00"'],
    ["12:60", '"12:60"'],
  ])("fails, setting no clock, when the app names %p", async (clock, named) => {
    const { io, calls, warn, warnings } = fakeIo({
      [READY]: JSON.stringify({ token: "t-1", clock }),
    });
    await expect(
      createIosDriver(io, { warn }).waitUntilReady(target, request, 1_000)
    ).rejects.toThrow(`qibla/ur/dark: the app named a clock it cannot read: ${named}`);
    expect(calls.some((call) => call.includes("--time"))).toBe(false);
    expect(warnings).toEqual([]);
  });

  test("names the capture and its token when the app never signals", async () => {
    const { io } = fakeIo();
    await expect(createIosDriver(io).waitUntilReady(target, request, 1_000)).rejects.toThrow(
      "qibla/ur/dark: no ready signal for t-1 within 1000 ms"
    );
  });

  test("sets the theme and pins the status bar, then puts the theme back", async () => {
    const { io, calls } = fakeIo();
    const driver = createIosDriver(io);
    await driver.prepare(target, { locale: AppLocale.AR, theme: "dark" });
    await driver.restore(target);
    const simctl = calls.map((c) => c.slice(2, 5).join(" "));
    expect(simctl).toContain("ui U1 appearance");
    expect(calls).toContainEqual(["xcrun", "simctl", "ui", UDID, "appearance", "dark"]);
    expect(simctl).toContain("status_bar U1 override");
    expect(calls).toContainEqual(["xcrun", "simctl", "status_bar", UDID, "clear"]);
    expect(calls.at(-1)).toEqual(["xcrun", "simctl", "ui", UDID, "appearance", "light"]);
  });

  test("pins the same status bar as the store-shot runner", async () => {
    const { io, calls } = fakeIo();
    await createIosDriver(io).prepare(target, { locale: AppLocale.AR, theme: "dark" });
    expect(calls).toContainEqual(["xcrun", ...pinnedStatusBarArgs(UDID)]);
  });

  // "charged" draws the plugged-in green bolt; a full battery on no charger does not.
  test("pins a full battery that is not charging", async () => {
    const { io, calls } = fakeIo();
    await createIosDriver(io).prepare(target, { locale: AppLocale.AR, theme: "dark" });
    const pin = calls.find((call) => call.includes("override"));
    expect(pin).toBeDefined();
    const args = pin ?? [];
    expect(args[args.indexOf("--batteryState") + 1]).toBe("discharging");
    expect(args[args.indexOf("--batteryLevel") + 1]).toBe("100");
  });

  // simctl prints "unsupported" or "unknown" when it cannot read the style.
  test("leaves the theme alone when simctl could not read it", async () => {
    const { io, calls } = fakeIo({}, "unsupported");
    const driver = createIosDriver(io);
    await driver.prepare(target, { locale: AppLocale.AR, theme: "dark" });
    await driver.restore(target);
    expect(calls.at(-1)).toEqual(["xcrun", "simctl", "status_bar", UDID, "clear"]);
  });

  test("captures the display it was given, for a device with two screens", async () => {
    const { io, calls } = fakeIo();
    await createIosDriver(io, { display: "LCD-1" }).screenshot(target, "/out/a.png");
    expect(calls.at(-1)).toEqual([
      "xcrun",
      "simctl",
      "io",
      UDID,
      "screenshot",
      "--type=png",
      "--display=LCD-1",
      "/out/a.png",
    ]);
  });

  describe("a film", () => {
    const filmDriver = (io: Parameters<typeof createIosDriver>[0]) => {
      const driver = createIosDriver(io);
      if (!driver.waitUntilStepsDone || !driver.startRecording) throw new Error("no film support");
      return driver as Required<typeof driver>;
    };

    const ready = (stage: string, extra: object = {}) =>
      JSON.stringify({ token: "t-1", screen: "qibla", locale: "ur", stage, ...extra });

    test("waits past the ready stage until the steps are done", async () => {
      const { io, files } = fakeIo({ [READY]: ready("ready") });
      const waiting = filmDriver(io).waitUntilStepsDone(target, film, 10_000);
      files[READY] = ready("steps-done");
      await expect(waiting).resolves.toBeUndefined();
    });

    test("names the shot and the app's reason when a step could not run", async () => {
      const error = "qibla cannot next-page";
      const { io } = fakeIo({ [READY]: ready("steps-failed", { error }) });
      await expect(filmDriver(io).waitUntilStepsDone(target, film, 10_000)).rejects.toThrow(
        `page-turn (qibla/ur/dark): ${error}`
      );
    });

    test("records H.264 to a movie, then trims the head into an mp4", async () => {
      const { io, calls } = fakeIo();
      const recording = await filmDriver(io).startRecording(target, "/out/a.mp4");
      await recording.stop({ headMs: 1250 });
      expect(calls[0]).toEqual([
        "xcrun",
        "simctl",
        "io",
        UDID,
        "recordVideo",
        "--codec=h264",
        "--force",
        "/out/a.mp4.mov",
      ]);
      expect(calls.slice(1)).toEqual([
        ["stop"],
        [
          "avconvert",
          "--source",
          "/out/a.mp4.mov",
          "--output",
          "/out/a.mp4",
          "--preset",
          "PresetHighestQuality",
          "--start",
          "1.25",
          "--replace",
        ],
      ]);
    });
  });
});
