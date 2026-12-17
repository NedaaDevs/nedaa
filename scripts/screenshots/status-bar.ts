// The `simctl status_bar override` arguments a capture pins, so each runner
// shows the same clock, battery and signal.

import { PINNED_CLOCK, iosStatusTime } from "@/screenshot-mode/statusClock";

// A full battery on no charger: "charged" would draw the plugged-in bolt.
const BATTERY = ["--batteryState", "discharging", "--batteryLevel", "100"] as const;
const SIGNAL = ["--wifiBars", "3", "--cellularMode", "active", "--cellularBars", "4"] as const;

const override = (udid: string) => ["simctl", "status_bar", udid, "override"] as const;

/** The status bar at the pinned clock, as every store shot shows it. */
export const pinnedStatusBarArgs = (udid: string) =>
  [...override(udid), "--time", iosStatusTime(PINNED_CLOCK), ...BATTERY, ...SIGNAL] as const;

/** The status bar on the simulator's own clock, which a widget counts down from. */
export const realClockStatusBarArgs = (udid: string) =>
  [...override(udid), ...BATTERY, ...SIGNAL] as const;
