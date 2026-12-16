import { readFileSync } from "fs";
import { join } from "path";

import {
  resolveDeviceClass,
  DEVICE_CLASS,
  EXPANDED_MIN_DP,
  type DeviceClass,
} from "@/hooks/useDeviceClass";
import { PHONE, WINDOW_ROWS, WINDOWS } from "@/test-helpers/window";

/** Real point dimensions. */
const IPHONES = {
  // Narrower than any phone in the shared table.
  se: { width: 320, height: 568 },
  "15": PHONE,
  "15ProMax": WINDOWS.phoneLarge,
  duoOuter: WINDOWS.duoOuter,
  duoInner: WINDOWS.duoInner,
} as const;

const WIDEST_PHONE = IPHONES.duoOuter.width;

describe("device class", () => {
  it.each([
    ["se", DEVICE_CLASS.COMPACT],
    ["15", DEVICE_CLASS.COMPACT],
    ["15ProMax", DEVICE_CLASS.COMPACT],
    ["duoOuter", DEVICE_CLASS.COMPACT],
    ["duoInner", DEVICE_CLASS.EXPANDED],
  ] as const)("iPhone %s is %s", (device, expected) => {
    expect(resolveDeviceClass(IPHONES[device])).toBe(expected);
  });

  it("sits above every phone", () => {
    expect(EXPANDED_MIN_DP).toBeGreaterThan(WIDEST_PHONE);
  });

  it("reads the shorter edge, so orientation does not change the class", () => {
    const { width, height } = IPHONES.duoInner;

    expect(resolveDeviceClass({ width: height, height: width })).toBe(
      resolveDeviceClass({ width, height })
    );
  });
});

/** The class of each window in the shared table, which other suites draw from. */
const SHARED_CLASSES = {
  phone: DEVICE_CLASS.COMPACT,
  phoneLarge: DEVICE_CLASS.COMPACT,
  phoneSmallDisplay: DEVICE_CLASS.COMPACT,
  duoOuter: DEVICE_CLASS.COMPACT,
  duoInner: DEVICE_CLASS.EXPANDED,
  duoInnerHalf: DEVICE_CLASS.COMPACT,
  pixelFold: DEVICE_CLASS.EXPANDED,
  pixelProFold: DEVICE_CLASS.EXPANDED,
  foldEmulator: DEVICE_CLASS.EXPANDED,
  tabletSmall: DEVICE_CLASS.EXPANDED,
  tabletLarge: DEVICE_CLASS.EXPANDED,
  tabletLargeTurned: DEVICE_CLASS.EXPANDED,
  tabletAndroid: DEVICE_CLASS.EXPANDED,
  tabletAndroidShort: DEVICE_CLASS.EXPANDED,
  ipad11: DEVICE_CLASS.EXPANDED,
  ipad13: DEVICE_CLASS.EXPANDED,
  ipad11Half: DEVICE_CLASS.EXPANDED,
  ipad13Half: DEVICE_CLASS.EXPANDED,
  freeForm: DEVICE_CLASS.COMPACT,
  ipadShort: DEVICE_CLASS.COMPACT,
  duoInnerKeyboard: DEVICE_CLASS.EXPANDED,
  duoInnerTurnedKeyboard: DEVICE_CLASS.COMPACT,
  expandedMin: DEVICE_CLASS.EXPANDED,
  compactMax: DEVICE_CLASS.COMPACT,
} as const satisfies Record<keyof typeof WINDOWS, DeviceClass>;

describe("shared window table", () => {
  it.each(Object.keys(SHARED_CLASSES) as (keyof typeof SHARED_CLASSES)[])(
    "%s keeps its class both ways up",
    (name) => {
      const classes = WINDOW_ROWS.filter((row) => row.name === name).map(resolveDeviceClass);

      expect(classes).toEqual([SHARED_CLASSES[name], SHARED_CLASSES[name]]);
    }
  );
});

/** Parses `expanded: { minWidth: N, minHeight: M }` into a predicate over a window. */
const expandedMediaMatches = (window: { width: number; height: number }): boolean => {
  const source = readFileSync(join(__dirname, "../../../tamagui.config.ts"), "utf8");
  const block = source.match(/expanded: \{([^}]*)\}/);
  if (!block) throw new Error("expanded media query not found");

  const minWidth = block[1].match(/minWidth: (\d+)/);
  const minHeight = block[1].match(/minHeight: (\d+)/);

  return (
    (!minWidth || window.width >= Number(minWidth[1])) &&
    (!minHeight || window.height >= Number(minHeight[1]))
  );
};

// A primitive styling with `$expanded` and a screen branching on useDeviceClass() must
// reach the same answer for the same window, or one renders inside the other's branch.
describe("tamagui $expanded agrees with the hook", () => {
  it.each(WINDOW_ROWS)("$name, $orientation", (window) => {
    expect(expandedMediaMatches(window)).toBe(resolveDeviceClass(window) === DEVICE_CLASS.EXPANDED);
  });
});
