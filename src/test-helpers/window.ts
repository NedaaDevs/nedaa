import { Dimensions } from "react-native";
import { act } from "@testing-library/react-native";

import { DEVICE_CLASS, EXPANDED_MIN_DP, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { PHONE } from "@/test-helpers/windowSizes";

export { PHONE };

type WindowSize = { width: number; height: number };

/** A foldable's inner screen, open: the expanded class. */
export const FOLD = { width: 669, height: 951 } as const;

/**
 * Sets the window, as a fold, an unfold or a rotation would. Each test file starts
 * on PHONE (jest.setup.js); a file that sets another window restores its own.
 */
export const setWindow = ({ width, height }: WindowSize) =>
  act(() => {
    const size = { width, height, scale: 2, fontScale: 1 };
    Dimensions.set({ window: size, screen: size });
  });

/** Real windows, in points, as each device first draws the app upright. */
export const WINDOWS = {
  phone: { width: 375, height: 812 },
  phoneLarge: { width: 430, height: 932 },
  duoOuter: { width: 466, height: 678 },
  duoInner: { width: 669, height: 951 },
  tabletSmall: { width: 744, height: 1133 },
  tabletLarge: { width: 1024, height: 1366 },
  tabletLargeTurned: { width: 1366, height: 1024 },
  // adjustResize shrinks the window by the keyboard's height.
  duoInnerKeyboard: { width: 669, height: 620 },
  duoInnerTurnedKeyboard: { width: 951, height: 400 },
  // The class boundary: the shorter edge on it, and one point under it.
  expandedMin: { width: EXPANDED_MIN_DP, height: 800 },
  compactMax: { width: EXPANDED_MIN_DP - 1, height: 800 },
} as const satisfies Record<string, WindowSize>;

export const ORIENTATION = { UPRIGHT: "upright", TURNED: "turned" } as const;
export type Orientation = (typeof ORIENTATION)[keyof typeof ORIENTATION];

/** Every window in `WINDOWS`, upright and turned a quarter. */
export const WINDOW_ROWS = (Object.keys(WINDOWS) as (keyof typeof WINDOWS)[]).flatMap((name) => {
  const { width, height } = WINDOWS[name];
  return [
    { name, orientation: ORIENTATION.UPRIGHT, width, height },
    { name, orientation: ORIENTATION.TURNED, width: height, height: width },
  ];
});

/**
 * Where a block capped at `maxWidth` lands on `window`, `edge` in from each side:
 * full width on compact, centred under the cap on expanded. Yoga rounds a
 * half-point inset to the pixel grid.
 */
export const cappedSpan = (window: WindowSize, maxWidth: number, edge = 0) => {
  const room = window.width - 2 * edge;
  const width =
    resolveDeviceClass(window) === DEVICE_CLASS.EXPANDED ? Math.min(room, maxWidth) : room;
  return { left: Math.round((window.width - width) / 2), width };
};
