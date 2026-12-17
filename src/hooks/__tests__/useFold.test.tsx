import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import type { ReservedRegion } from "react-native-reserved-regions";
import { SafeAreaInsetsContext, type EdgeInsets } from "react-native-safe-area-context";

import { FOLD_AXIS, FOLD_STATE } from "@/constants/Fold";
import { RTLContext } from "@/contexts/RTLContext";
import { FoldProvider, useFold, type Fold, type FoldBand } from "@/hooks/useFold";
import {
  CAMERA,
  division,
  occlusion,
  regionsMock,
  reportRegions,
  resetRegions,
} from "@/test-helpers/reservedRegionsMock";
import { appSourceFiles, REPO_ROOT } from "@/test-helpers/routeTree";
import { PHONE, setWindow, WINDOWS } from "@/test-helpers/window";

jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);

type Size = { width: number; height: number };

const NO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const inApp = (isRTL: boolean, insets: EdgeInsets) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SafeAreaInsetsContext value={insets}>
        <RTLContext value={{ isRTL, direction: isRTL ? "rtl" : "ltr" }}>
          <FoldProvider>{children}</FoldProvider>
        </RTLContext>
      </SafeAreaInsetsContext>
    );
  };

const renderFold = async (isRTL = false, insets = NO_INSETS) => {
  const { result } = await renderHook(useFold, { wrapper: inApp(isRTL, insets) });
  return () => result.current;
};

const turned = ({ width, height }: Size) => ({ width: height, height: width });

const NO_FOLD: Fold = { state: FOLD_STATE.NONE };
const flat = (band: FoldBand): Fold => ({ state: FOLD_STATE.FLAT, band });
const vertical = (start: number, size: number): FoldBand => ({
  axis: FOLD_AXIS.VERTICAL,
  start,
  size,
});
const horizontal = (start: number, size: number): FoldBand => ({
  axis: FOLD_AXIS.HORIZONTAL,
  start,
  size,
});

const DUO_BOOK = { x: 455.5, y: 0, width: 40, height: 669 };
const DUO_TABLE = { x: 0, y: 455.5, width: 669, height: 40 };
const DUO_TURNED = turned(WINDOWS.duoInner);

/** What each device reports, and the fold a screen gets. */
const DEVICES: readonly (readonly [string, Size, readonly ReservedRegion[], Fold])[] = [
  ["slab phone", PHONE, [CAMERA], NO_FOLD],
  ["tablet", WINDOWS.tabletLarge, [], NO_FOLD],
  ["Duo, closed", WINDOWS.duoOuter, [CAMERA], NO_FOLD],
  ["Duo, open", DUO_TURNED, [], NO_FOLD],
  ["Duo, half open as a book", DUO_TURNED, [CAMERA, division(DUO_BOOK)], flat(vertical(455.5, 40))],
  [
    "Duo, half open on a table",
    WINDOWS.duoInner,
    [division(DUO_TABLE)],
    flat(horizontal(455.5, 40)),
  ],
  ["Pixel Fold, flat", WINDOWS.pixelFold, [], NO_FOLD],
  [
    "Pixel Fold, half open as a book",
    WINDOWS.pixelFold,
    [division({ x: 350.5, y: 0, width: 0, height: 841 })],
    flat(vertical(350.5, 0)),
  ],
  [
    "Pixel Fold, half open on a table",
    turned(WINDOWS.pixelFold),
    [division({ x: 0, y: 350.5, width: 841, height: 0 })],
    flat(horizontal(350.5, 0)),
  ],
  [
    "wide hinge, flat",
    WINDOWS.foldEmulator,
    [division({ x: 324, y: 0, width: 26, height: 841 })],
    flat(vertical(324, 26)),
  ],
];

beforeEach(() => {
  resetRegions();
  return reportRegions([]);
});
afterEach(() => setWindow(PHONE));

describe("useFold", () => {
  describe.each(DEVICES)("%s", (_name, window, regions, expected) => {
    beforeEach(() => setWindow(window));

    it("reads where the fold is from the regions", async () => {
      await reportRegions(regions);
      const fold = await renderFold();
      expect(fold()).toEqual(expected);
    });

    it("finds no fold when nothing is reported", async () => {
      const fold = await renderFold();
      expect(fold()).toEqual(NO_FOLD);
    });
  });

  it("follows the regions as they change, and stops listening when the root goes", async () => {
    await setWindow(DUO_TURNED);
    const { result, unmount } = await renderHook(useFold, { wrapper: inApp(false, NO_INSETS) });
    await reportRegions([division(DUO_BOOK)]);
    expect(result.current).toEqual(flat(vertical(455.5, 40)));
    await reportRegions([]);
    expect(result.current).toEqual(NO_FOLD);

    await unmount();
    expect(regionsMock.listeners.size).toBe(0);
  });

  describe("the band", () => {
    const offCentre = division({ x: 228, y: 0, width: 20, height: 841 });

    it("starts from the side reading starts on", async () => {
      await setWindow(WINDOWS.foldEmulator);
      await reportRegions([offCentre]);
      const ltr = await renderFold();
      const rtl = await renderFold(true);
      expect(ltr()).toEqual(flat(vertical(228, 20)));
      expect(rtl()).toEqual(flat(vertical(674 - 228 - 20, 20)));
    });

    it("keeps a horizontal fold's distance from the top in either direction", async () => {
      await setWindow(WINDOWS.duoInner);
      await reportRegions([division({ ...DUO_TABLE, y: 300 })]);
      const fold = await renderFold(true);
      expect(fold()).toEqual(flat(horizontal(300, 40)));
    });

    it("drops the old fold while a turned window waits for the new one", async () => {
      await setWindow(DUO_TURNED);
      await reportRegions([division(DUO_BOOK)]);
      const fold = await renderFold();
      await setWindow(WINDOWS.duoInner);
      expect(fold()).toEqual(NO_FOLD);
      await reportRegions([division(DUO_TABLE)]);
      expect(fold()).toEqual(flat(horizontal(455.5, 40)));
    });

    it("accepts a band that misses the window's edges by rounding", async () => {
      await setWindow({ width: 673.5, height: 841.1 });
      await reportRegions([division({ x: 336.8, y: 0, width: 0.4, height: 840.8 })]);
      const fold = await renderFold();
      expect(fold().state).toBe(FOLD_STATE.FLAT);
    });

    it("never takes a camera area for a fold, even one that crosses the window", async () => {
      await setWindow(WINDOWS.foldEmulator);
      await reportRegions([occlusion({ x: 324, y: 0, width: 26, height: 841 })]);
      const fold = await renderFold();
      expect(fold()).toEqual(NO_FOLD);
    });

    it.each([
      ["on the window's first edge", { x: 0, y: 0, width: 20, height: 841 }],
      ["on the window's last edge", { x: 654, y: 0, width: 20, height: 841 }],
      ["outside the window", { x: 700, y: 0, width: 20, height: 841 }],
    ])("ignores a fold %s, which divides nothing", async (_where, frame) => {
      await setWindow(WINDOWS.foldEmulator);
      await reportRegions([division(frame)]);
      const fold = await renderFold();
      expect(fold()).toEqual(NO_FOLD);
    });
  });

  describe("the box the fold is measured in", () => {
    beforeEach(async () => {
      // The window counts a bar the app does not draw under.
      await setWindow({ width: 700, height: 900 });
      await reportRegions([division({ x: 228, y: 0, width: 20, height: 841 })]);
    });

    it("is the app's own, not the window's", async () => {
      regionsMock.box = WINDOWS.foldEmulator;
      const fold = await renderFold(true);
      expect(fold()).toEqual(flat(vertical(426, 20)));
    });

    it("gives no fold before the app is laid out", async () => {
      regionsMock.box = null;
      const fold = await renderFold();
      expect(fold()).toEqual(NO_FOLD);
    });
  });

  // The frame is padded by the side insets; a screen starts at the frame.
  describe("beside a side inset of 80", () => {
    const AT_LEFT = { ...NO_INSETS, left: 80 };
    const AT_RIGHT = { ...NO_INSETS, right: 80 };

    it.each([
      ["left", "LTR", AT_LEFT, false, 148],
      ["left", "RTL", AT_LEFT, true, 426],
      ["right", "LTR", AT_RIGHT, false, 228],
      ["right", "RTL", AT_RIGHT, true, 346],
    ])("on the %s in %s, measures a vertical fold from the frame", async (...row) => {
      const [, , insets, isRTL, start] = row;
      await setWindow(WINDOWS.foldEmulator);
      await reportRegions([division({ x: 228, y: 0, width: 20, height: 841 })]);
      const fold = await renderFold(isRTL, insets);
      expect(fold()).toEqual(flat(vertical(start, 20)));
    });

    it.each([
      ["LTR", false],
      ["RTL", true],
    ])("leaves a horizontal fold where it is in %s", async (_way, isRTL) => {
      await setWindow(WINDOWS.duoInner);
      await reportRegions([division({ ...DUO_TABLE, y: 300 })]);
      const fold = await renderFold(isRTL, { ...AT_LEFT, top: 50 });
      expect(fold()).toEqual(flat(horizontal(300, 40)));
    });

    it.each([
      ["first", AT_LEFT, 60],
      ["last", AT_RIGHT, 594],
    ])("gives a screen no fold that lies in the %s edge's inset", async (_edge, insets, x) => {
      await setWindow(WINDOWS.foldEmulator);
      await reportRegions([division({ x, y: 0, width: 20, height: 841 })]);
      const fold = await renderFold(false, insets);
      expect(fold()).toEqual(NO_FOLD);
    });
  });

  it("finds no fold where no provider is mounted", async () => {
    const { result } = await renderHook(useFold);
    expect(result.current).toEqual(NO_FOLD);
  });
});

it("is the only file that reads a fold package, and reads no hinge", () => {
  const importers = (name: string) =>
    appSourceFiles().filter((file) =>
      new RegExp(`["']${name}["'/]`).test(readFileSync(join(REPO_ROOT, file), "utf8"))
    );
  expect(importers("react-native-reserved-regions")).toEqual(["src/hooks/useFold.tsx"]);
  // The hinge package starts a sensor at launch, so it waits for a reader of the posture.
  expect(importers("expo-hinge")).toEqual([]);
});
