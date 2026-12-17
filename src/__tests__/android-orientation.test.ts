import { readFileSync } from "node:fs";
import { join } from "node:path";

import { AndroidConfig } from "@expo/config-plugins";

import appJson from "../../app.json";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import { REPO_ROOT } from "@/test-helpers/routeTree";

// Before Android 16, MainActivity.kt lifts the manifest lock on large displays.
const MANIFEST = join(REPO_ROOT, "android", "app", "src", "main", "AndroidManifest.xml");
const MAIN_ACTIVITY = join(
  REPO_ROOT,
  "android/app/src/main/java/dev/nedaa/android/MainActivity.kt"
);

const { getMainActivityOrThrow, readAndroidManifestAsync } = AndroidConfig.Manifest;
const { setAndroidOrientation, SCREEN_ORIENTATION_ATTRIBUTE } = AndroidConfig.Orientation;

const EXPO_ORIENTATIONS = ["default", "portrait", "landscape"] as const;

/** app.json's value, refused unless Expo accepts it. */
const expoOrientation = (value: unknown) => {
  const orientation = EXPO_ORIENTATIONS.find((known) => known === value);
  if (orientation === undefined) throw new Error(`Expo has no orientation "${String(value)}"`);
  return orientation;
};

const manifestOrientation = async () =>
  getMainActivityOrThrow(await readAndroidManifestAsync(MANIFEST)).$[SCREEN_ORIENTATION_ATTRIBUTE];

const kotlin = readFileSync(MAIN_ACTIVITY, "utf8");

/** The value MainActivity requests below the large-screen line. */
const smallDisplayRequest = kotlin
  .match(/\}\s*else\s*\{\s*ActivityInfo\.SCREEN_ORIENTATION_(\w+)\s*\}/)?.[1]
  ?.toLowerCase();

const ROTATE_MIN_DP = Number(kotlin.match(/ROTATE_MIN_SMALLEST_WIDTH_DP\s*=\s*(\d+)/)?.[1]);

type Size = { width: number; height: number };

/** MainActivity's rule, mirrored here; the shape test pins the Kotlin to it. */
const liftsLock = (display: Size) => Math.min(display.width, display.height) >= ROTATE_MIN_DP;

const turned = ({ width, height }: Size): Size => ({ width: height, height: width });

/** Full-screen windows on real devices, in dp, held upright. */
const FULL_SCREEN = [
  { device: "Pixel 7", width: 412, height: 915 },
  { device: "Galaxy S24 Ultra", width: 384, height: 824 },
  { device: "Pixel Fold, outer", width: 411, height: 797 },
  { device: "7-inch tablet", width: 533, height: 853 },
  { device: "Surface Duo, one screen", width: 540, height: 720 },
  { device: "Just under the class line", width: 559, height: 900 },
  { device: "On the class line", width: 560, height: 900 },
  { device: "Pixel Fold, inner", width: 841, height: 701 },
  { device: "Galaxy Z Fold5, inner", width: 690, height: 838 },
  { device: "Galaxy Tab A 7", width: 600, height: 960 },
  { device: "Galaxy Tab S9", width: 800, height: 1280 },
  { device: "Pixel Tablet", width: 1280, height: 800 },
];

/** A tablet in split screen: the display is large, the pane is COMPACT. */
const SPLIT_PANE = { display: { width: 1280, height: 800 }, window: { width: 400, height: 800 } };

describe("Android orientation", () => {
  it("keeps the lock prebuild would write from app.json", async () => {
    const regenerated = setAndroidOrientation(
      { orientation: expoOrientation(appJson.expo.orientation) },
      await readAndroidManifestAsync(MANIFEST)
    );

    expect(getMainActivityOrThrow(regenerated).$[SCREEN_ORIENTATION_ATTRIBUTE]).toBe(
      await manifestOrientation()
    );
  });

  // A phone starts under the manifest lock; asking for another would turn it.
  it("asks a small display for the manifest's own lock", async () => {
    expect(smallDisplayRequest).toBe(await manifestOrientation());
  });

  it("compares the display's shorter edge with the line in MainActivity", () => {
    expect(kotlin).toContain("minOf(bounds.width(), bounds.height())");
    expect(kotlin).toContain("displaySmallestWidthDp(config) >= ROTATE_MIN_SMALLEST_WIDTH_DP");
  });

  // Both read the shorter edge, so a full-screen window keeps one class.
  it("rotates no full-screen window while it is COMPACT", () => {
    const compactWhileRotating = FULL_SCREEN.filter(liftsLock)
      .filter((window) =>
        [window, turned(window)].some((size) => resolveDeviceClass(size) === DEVICE_CLASS.COMPACT)
      )
      .map(({ device }) => device);

    expect(compactWhileRotating).toEqual([]);
  });

  it("keeps every phone and folded screen upright, and lets the rest turn", () => {
    const upright = FULL_SCREEN.filter((window) => !liftsLock(window)).map(({ device }) => device);

    expect(upright).toEqual([
      "Pixel 7",
      "Galaxy S24 Ultra",
      "Pixel Fold, outer",
      "7-inch tablet",
      "Surface Duo, one screen",
      "Just under the class line",
      "On the class line",
    ]);
  });

  // The display decides, so a COMPACT pane is not letterboxed, as on Android 16.
  it("lifts the lock for a COMPACT split pane on a large display", () => {
    expect(liftsLock(SPLIT_PANE.display)).toBe(true);
    expect(resolveDeviceClass(SPLIT_PANE.window)).toBe(DEVICE_CLASS.COMPACT);
  });
});
