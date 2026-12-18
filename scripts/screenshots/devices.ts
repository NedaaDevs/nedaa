import type { Island } from "./capture/island.ts";

export const PLATFORM = { IOS: "ios", ANDROID: "android" } as const;
export type Platform = (typeof PLATFORM)[keyof typeof PLATFORM];
export const PLATFORMS: readonly Platform[] = Object.values(PLATFORM);

/** The device mockup the compositor draws around a capture. */
export const CHROME = { IPHONE: "iphone", ANDROID: "android", TABLET: "tablet" } as const;
export type Chrome = (typeof CHROME)[keyof typeof CHROME];

/** A store image's size and mockup, and on Google Play its image folder. */
export type StoreSlot = { width: number; height: number; chrome: Chrome; playFolder?: string };

/** The page a store image is drawn on. */
export type Canvas = StoreSlot & { platform: Platform };

// A device the store images are made for. `model` matches an iOS simulator's
// device type or an Android emulator's AVD name on this machine.
export type Device = {
  id: string;
  platform: Platform;
  model: RegExp;
  store?: StoreSlot;
  // A Dynamic Island the simulator may draw into a capture; none, no check.
  island?: Island;
};

export const DEVICES = [
  {
    id: "iphone-6.9",
    platform: PLATFORM.IOS,
    model: /^iPhone-\d+-Pro-Max$/,
    store: { width: 1290, height: 2796, chrome: CHROME.IPHONE },
    island: { x: 660, y: 97, halfWidth: 142 },
  },
  {
    id: "iphone-6.5",
    platform: PLATFORM.IOS,
    model: /^iPhone-(XS-Max|11-Pro-Max)$/,
    store: { width: 1242, height: 2688, chrome: CHROME.IPHONE },
  },
  {
    id: "ipad-13",
    platform: PLATFORM.IOS,
    model: /^iPad-Pro-13-inch/,
    store: { width: 2064, height: 2752, chrome: CHROME.TABLET },
  },
  {
    id: "android-phone",
    platform: PLATFORM.ANDROID,
    model: /^Pixel_\d/,
    store: { width: 1080, height: 1920, chrome: CHROME.ANDROID, playFolder: "phoneScreenshots" },
  },
  {
    id: "android-tablet-7",
    platform: PLATFORM.ANDROID,
    model: /^(Nexus_7|Tablet_7)/i,
    store: { width: 1080, height: 1920, chrome: CHROME.TABLET, playFolder: "sevenInchScreenshots" },
  },
  {
    id: "android-tablet-10",
    platform: PLATFORM.ANDROID,
    model: /^(Pixel_Tablet|Tablet_10)/i,
    store: { width: 1440, height: 2560, chrome: CHROME.TABLET, playFolder: "tenInchScreenshots" },
  },
  // Raw only: fastlane has no Google Play image folder for foldables.
  {
    id: "android-foldable",
    platform: PLATFORM.ANDROID,
    model: /fold/i,
  },
] as const satisfies readonly Device[];

export type DeviceId = (typeof DEVICES)[number]["id"];

/** The device each platform's commands use when none is named. */
export const DEFAULT_DEVICE: Record<Platform, DeviceId> = {
  [PLATFORM.IOS]: "iphone-6.9",
  [PLATFORM.ANDROID]: "android-phone",
};

export const devicesFor = (platform: Platform): Device[] =>
  DEVICES.filter((device) => device.platform === platform);

/** A simulator or emulator on this machine, running or not. */
export type Target = {
  platform: Platform;
  // The id simctl, adb and Maestro address it by: a UDID or an adb serial.
  serial: string;
  name: string;
  model: string;
  running: boolean;
};

export type Resolved = { id: string; target: Target; store?: StoreSlot; island?: Island };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const named = (targets: readonly Target[], name: string) =>
  targets.find((t) => same(t.serial, name) || same(t.name, name));

/** A folder-safe id for a device with no registry entry, from its name. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-|-$/g, "");

// `query` is a registry id or a device's name or serial. A registry id takes
// the device `on` names, else one of its model, running before stopped.
export const resolveDevice = (opts: {
  query: string;
  on?: string;
  targets: readonly Target[];
  registry?: readonly Device[];
}): Resolved => {
  const { query, on, targets, registry = DEVICES } = opts;
  const entry: Device | undefined = registry.find((device) => device.id === query);
  if (entry) {
    const pick = on === undefined ? undefined : named(targets, on);
    if (on !== undefined && !pick) {
      throw new Error(`--on=${on} names no device here. On this machine: ${list(targets)}`);
    }
    const ofModel = targets.filter((t) => entry.model.test(t.model));
    const target = pick ?? ofModel.find((t) => t.running) ?? ofModel[0];
    if (!target) {
      throw new Error(
        `No device on this machine matches ${entry.id} (${entry.model}). ` +
          `Create one, or name the one to use with --on=<name>.`
      );
    }
    return { id: entry.id, target, store: entry.store, island: entry.island };
  }
  const target = named(targets, query);
  if (!target) {
    throw new Error(
      `Unknown device: ${query}. Registry: ${registry.map((d) => d.id).join(", ")}. ` +
        `On this machine: ${list(targets)}`
    );
  }
  return { id: slug(target.name), target, store: undefined };
};

const list = (targets: readonly Target[]) =>
  targets.map((t) => `${t.name}${t.running ? " (running)" : ""}`).join(", ") || "none";
