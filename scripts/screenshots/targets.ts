import { execFileSync } from "node:child_process";
import { PLATFORM, type Platform, type Target } from "./devices.ts";

const DEVICE_TYPE_PREFIX = "com.apple.CoreSimulator.SimDeviceType.";

type SimctlList = {
  devices: Record<
    string,
    { udid: string; name: string; state: string; deviceTypeIdentifier: string }[]
  >;
};

/** The simulators `xcrun simctl list devices available -j` prints. */
export const parseSimctl = (json: string): Target[] =>
  Object.values((JSON.parse(json) as SimctlList).devices)
    .flat()
    .map((sim) => ({
      platform: PLATFORM.IOS,
      serial: sim.udid,
      name: sim.name,
      model: sim.deviceTypeIdentifier.replace(DEVICE_TYPE_PREFIX, ""),
      running: sim.state === "Booted",
    }));

/** The online serials `adb devices` prints, one `<serial>\t<state>` per row. */
export const parseAdbSerials = (out: string): string[] =>
  out
    .split("\n")
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter(([serial, state]) => serial && state === "device")
    .map(([serial]) => serial);

// A missing tool (no Xcode, no Android SDK) means no devices of that platform.
const read = (cmd: string, args: string[]): string | null => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
};

const iosTargets = (): Target[] => {
  const json = read("xcrun", ["simctl", "list", "devices", "available", "-j"]);
  return json === null ? [] : parseSimctl(json);
};

// A running emulator is named by its AVD; a stopped AVD has no serial yet.
const androidTargets = (): Target[] => {
  const running = parseAdbSerials(read("adb", ["devices"]) ?? "").map((serial) => {
    const avd = read("adb", ["-s", serial, "emu", "avd", "name"])?.split("\n")[0].trim();
    const name = avd || serial;
    return { platform: PLATFORM.ANDROID, serial, name, model: name, running: true };
  });
  const runningNames = new Set(running.map((t) => t.name));
  const stopped = (read("emulator", ["-list-avds"]) ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((avd) => avd && !runningNames.has(avd))
    .map((avd) => ({
      platform: PLATFORM.ANDROID,
      serial: "",
      name: avd,
      model: avd,
      running: false,
    }));
  return [...running, ...stopped];
};

/** Every simulator or emulator of a platform on this machine. */
export const findTargets = (platform: Platform): Target[] =>
  platform === PLATFORM.IOS ? iosTargets() : androidTargets();

/** Starts a stopped target and waits until it can take commands. */
export const startTarget = (target: Target): Target => {
  if (target.running) return target;
  if (target.platform === PLATFORM.ANDROID) {
    throw new Error(`${target.name} is not running. Start it with: emulator -avd ${target.name}`);
  }
  console.log(`[device] booting ${target.name}`);
  execFileSync("xcrun", ["simctl", "boot", target.serial], { stdio: "inherit" });
  execFileSync("xcrun", ["simctl", "bootstatus", target.serial, "-b"], { stdio: "ignore" });
  return { ...target, running: true };
};
