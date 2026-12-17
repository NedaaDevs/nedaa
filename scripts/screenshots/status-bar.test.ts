import { describe, expect, test } from "bun:test";
import { pinnedStatusBarArgs, realClockStatusBarArgs } from "./status-bar.ts";

const UDID = "U1";
const valueOf = (args: readonly string[], flag: string) => args[args.indexOf(flag) + 1];

// "charged" draws the plugged-in bolt; a full battery on no charger does not.
describe.each([
  ["pinned clock", pinnedStatusBarArgs(UDID)],
  ["real clock", realClockStatusBarArgs(UDID)],
])("the %s status bar", (_name, args) => {
  test("overrides the given simulator", () => {
    expect(args.slice(0, 4)).toEqual(["simctl", "status_bar", UDID, "override"]);
  });

  test("shows a full battery that is not charging", () => {
    expect(valueOf(args, "--batteryState")).toBe("discharging");
    expect(valueOf(args, "--batteryLevel")).toBe("100");
  });

  test("shows full signal", () => {
    expect(valueOf(args, "--wifiBars")).toBe("3");
    expect(valueOf(args, "--cellularBars")).toBe("4");
  });
});

describe("the clock", () => {
  test("is pinned to 9:41 on the pinned bar", () => {
    expect(valueOf(pinnedStatusBarArgs(UDID), "--time")).toBe("9:41");
  });

  test("is left to the simulator on the real-clock bar", () => {
    expect(realClockStatusBarArgs(UDID)).not.toContain("--time");
  });
});
