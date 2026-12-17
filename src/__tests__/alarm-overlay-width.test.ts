import { readFileSync } from "node:fs";
import { join } from "node:path";

import { RINGING_MAX_WIDTH } from "@/constants/AlarmRinging";
import { REPO_ROOT } from "@/test-helpers/routeTree";

// Android's overlay card and the JS ringing column cap at one width.
const OVERLAY_SERVICE = join(
  REPO_ROOT,
  "modules/expo-alarm/android/src/main/java/expo/modules/alarm/AlarmOverlayService.kt"
);

const kotlin = readFileSync(OVERLAY_SERVICE, "utf8");

const MAX_WIDTH_DP = Number(kotlin.match(/const val MAX_WIDTH_DP\s*=\s*(\d+)/)?.[1]);

/** RingingCard.widthPx, mirrored here; the shape test pins the Kotlin to it. */
const overlayCardPx = (availablePx: number, density: number) =>
  Math.min(availablePx, Math.trunc(MAX_WIDTH_DP * density));

/** RingingColumn's width in a window: all of it, at most its max width. */
const ringingColumnDp = (windowDp: number) => Math.min(windowDp, RINGING_MAX_WIDTH);

/** Windows on real devices, in dp, with their density. */
const WINDOWS = [
  { device: "Pixel 7, upright", widthDp: 412, density: 2.625 },
  { device: "Galaxy S24 Ultra, upright", widthDp: 384, density: 3.75 },
  { device: "Pixel 7, turned", widthDp: 915, density: 2.625 },
  { device: "Pixel Fold, inner", widthDp: 841, density: 2.625 },
  { device: "Galaxy Tab S9", widthDp: 1280, density: 2 },
  { device: "Low-density tablet", widthDp: 1232, density: 1 },
];

describe("Android overlay card width", () => {
  it("caps the card with RingingCard.widthPx's rule", () => {
    expect(kotlin).toContain("minOf(availablePx, (MAX_WIDTH_DP * density).toInt())");
  });

  it.each(WINDOWS)("matches the ringing column on $device", ({ widthDp, density }) => {
    const cardPx = overlayCardPx(widthDp * density, density);

    // The Kotlin cap truncates to whole pixels, so the two differ by under one.
    expect(Math.abs(cardPx - ringingColumnDp(widthDp) * density)).toBeLessThan(1);
  });
});
