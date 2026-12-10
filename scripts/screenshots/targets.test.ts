import { describe, expect, test } from "bun:test";
import { PLATFORM } from "./devices.ts";
import { parseAdbSerials, parseSimctl } from "./targets.ts";

describe("parseSimctl", () => {
  test("reads each simulator's udid, name, model and state", () => {
    const json = JSON.stringify({
      devices: {
        "com.apple.CoreSimulator.SimRuntime.iOS-27-2": [
          {
            udid: "U1",
            name: "store-captures-2",
            state: "Booted",
            deviceTypeIdentifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max",
          },
          {
            udid: "U2",
            name: "iPad Pro 13-inch (M5)",
            state: "Shutdown",
            deviceTypeIdentifier: "com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-12GB",
          },
        ],
      },
    });
    expect(parseSimctl(json)).toEqual([
      {
        platform: PLATFORM.IOS,
        serial: "U1",
        name: "store-captures-2",
        model: "iPhone-17-Pro-Max",
        running: true,
      },
      {
        platform: PLATFORM.IOS,
        serial: "U2",
        name: "iPad Pro 13-inch (M5)",
        model: "iPad-Pro-13-inch-M5-12GB",
        running: false,
      },
    ]);
  });
});

describe("parseAdbSerials", () => {
  test("keeps the serials that are online", () => {
    const out = "List of devices attached\nemulator-5554\tdevice\nemulator-5556\toffline\n\n";
    expect(parseAdbSerials(out)).toEqual(["emulator-5554"]);
  });
});
