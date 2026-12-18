import { describe, expect, test } from "bun:test";
import {
  DEVICES,
  devicesFor,
  PLATFORM,
  resolveDevice,
  type Device,
  type Target,
} from "./devices.ts";

const phone: Device = {
  id: "phone",
  platform: PLATFORM.IOS,
  model: /^iPhone-\d+-Pro-Max$/,
  store: { width: 1290, height: 2796, chrome: "iphone" },
};
const tablet: Device = { id: "tablet", platform: PLATFORM.IOS, model: /^iPad-Pro-13/ };
const registry = [phone, tablet];

const target = (over: Partial<Target>): Target => ({
  platform: PLATFORM.IOS,
  serial: "UDID-1",
  name: "iPhone 18 Pro Max",
  model: "iPhone-18-Pro-Max",
  running: false,
  ...over,
});

describe("resolveDevice", () => {
  test("fills a registry entry with a running device of its model before a stopped one", () => {
    const stopped = target({ serial: "A" });
    const running = target({ serial: "B", running: true });
    const resolved = resolveDevice({ query: "phone", targets: [stopped, running], registry });
    expect(resolved).toEqual({ id: "phone", target: running, store: phone.store });
  });

  test("boots a stopped device of the model when none runs", () => {
    const stopped = target({ serial: "A" });
    expect(resolveDevice({ query: "phone", targets: [stopped], registry }).target).toBe(stopped);
  });

  test("fills a registry entry with the device --on names, whatever its model", () => {
    const mine = target({ serial: "MINE", name: "store-captures-2", model: "iPhone-17-Pro" });
    const other = target({ serial: "OTHER", running: true });
    const resolved = resolveDevice({
      query: "phone",
      on: "store-captures-2",
      targets: [other, mine],
      registry,
    });
    expect(resolved.target).toBe(mine);
    expect(resolved.id).toBe("phone");
  });

  test("captures on any named device at its own size, with no registry entry", () => {
    const mine = target({ serial: "MINE", name: "Store Captures 2" });
    const resolved = resolveDevice({ query: "store captures 2", targets: [mine], registry });
    expect(resolved).toEqual({ id: "store-captures-2", target: mine, store: undefined });
  });

  test("finds a named device by its serial too", () => {
    const mine = target({ serial: "emulator-5554", platform: PLATFORM.ANDROID, name: "Pixel" });
    expect(resolveDevice({ query: "emulator-5554", targets: [mine], registry }).target).toBe(mine);
  });

  test("names what exists when nothing matches", () => {
    expect(() => resolveDevice({ query: "nope", targets: [target({})], registry })).toThrow(
      /Unknown device: nope\. Registry: phone, tablet\. On this machine: iPhone 18 Pro Max/
    );
  });

  test("says how to get a device when a registry model has none", () => {
    expect(() => resolveDevice({ query: "tablet", targets: [target({})], registry })).toThrow(
      /No device on this machine matches tablet/
    );
  });

  test("rejects an --on name that matches nothing", () => {
    expect(() =>
      resolveDevice({ query: "phone", on: "ghost", targets: [target({})], registry })
    ).toThrow(/--on=ghost/);
  });
});

describe("device registry", () => {
  test("gives every device a unique id", () => {
    const ids = DEVICES.map((device) => device.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("finds a foldable emulator by its AVD name, and no phone", () => {
    const foldable = target({
      platform: PLATFORM.ANDROID,
      serial: "emulator-5554",
      name: "Foldable_API36",
      model: "Foldable_API36",
    });
    const { target: found, store } = resolveDevice({
      query: "android-foldable",
      targets: [target({ platform: PLATFORM.ANDROID, model: "Pixel_9" }), foldable],
    });
    expect(found).toEqual(foldable);
    expect(store).toBeUndefined();
  });

  // Google Play takes tablet shots at 16:9 or 9:16, each side 1080 to 7680 px.
  test("sizes the Android tablets as Google Play takes them", () => {
    const tablets = devicesFor(PLATFORM.ANDROID).filter((d) => /tablet/.test(d.id));
    expect(tablets.map((d) => d.id).sort()).toEqual(["android-tablet-10", "android-tablet-7"]);
    for (const { store } of tablets) {
      if (!store) throw new Error("a store device needs its size");
      expect(store.width * 16).toBe(store.height * 9);
      expect(Math.min(store.width, store.height)).toBeGreaterThanOrEqual(1080);
      expect(Math.max(store.width, store.height)).toBeLessThanOrEqual(7680);
    }
  });
});
