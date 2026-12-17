import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { PANES, PANE_WIDTH } from "@/constants/Panes";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { DEVICE_CLASS, resolveDeviceClass, type DeviceClass } from "@/hooks/useDeviceClass";
import { WINDOWS, WINDOW_ROWS } from "@/test-helpers/window";
import { paneLayout } from "@/utils/paneLayout";

const { ONE, TWO } = PANES;
const NO_INSETS = { left: 0, right: 0 };
/** A camera or a three-button bar on one side of a turned phone. */
const SIDE_INSET = 80;
/** The inset a turned notched iPhone keeps on each side. */
const BOTH_INSET = 59;
const INSETS = [NO_INSETS, { left: SIDE_INSET, right: 0 }, { left: 0, right: SIDE_INSET }];
const SCALES = Object.values(TEXT_SIZE_MULTIPLIERS);

describe("how many panes a window holds", () => {
  const { duoOuter, duoInner, pixelFold, pixelProFold, foldEmulator, tabletSmall, ipad11 } =
    WINDOWS;
  it.each([
    // name, width, text scale, panes
    ["phone", WINDOWS.phone.width, 1, ONE],
    ["Duo closed", duoOuter.width, 1, ONE],
    ["Duo open, upright", duoInner.width, 1, ONE],
    ["Duo open, turned", duoInner.height, 1, TWO],
    ["Pixel Fold", pixelFold.width, 1, TWO],
    ["Pixel 9 Pro Fold", pixelProFold.width, 1, TWO],
    ["Fold7, upright", 656, 1, ONE],
    ["Fold7, turned", 728, 1, TWO],
    ["foldable emulator, upright", foldEmulator.width, 1, ONE],
    ["foldable emulator, turned", foldEmulator.height, 1, TWO],
    ["iPad mini", tabletSmall.width, 1, TWO],
    ["iPad 11", ipad11.width, 1, TWO],
    ["iPad 11 half", WINDOWS.ipad11Half.width, 1, ONE],
    ["iPad 13 half", WINDOWS.ipad13Half.width, 1, ONE],
    ["iPad 13, turned", WINDOWS.ipad13.height, 1, TWO],
    ["Android tablet", WINDOWS.tabletAndroid.width, 1, TWO],
    ["Android tablet half", 640, 1, ONE],
    ["free-form window", WINDOWS.freeForm.width, 1, TWO],
    ["just room for two", 696, 1, TWO],
    ["one point short", 695, 1, ONE],
    ["iPad mini, large text", tabletSmall.width, 1.15, ONE],
    ["iPad 11, large text", ipad11.width, 1.15, TWO],
    ["Duo turned, extra large text", duoInner.height, 1.3, TWO],
    ["Duo turned, largest text", duoInner.height, 1.5, ONE],
    ["iPad 11 turned, largest text", ipad11.height, 1.5, TWO],
    // One point short of each text size's threshold, then the threshold itself.
    ["large text, one point short", 797, 1.15, ONE],
    ["large text, just room for two", 798, 1.15, TWO],
    ["extra large text, one point short", 899, 1.3, ONE],
    ["extra large text, just room for two", 900, 1.3, TWO],
    ["largest text, one point short", 1035, 1.5, ONE],
    ["largest text, just room for two", 1036, 1.5, TWO],
  ])("%s (%i wide, text x%d): %s", (_name, width, textScale, panes) => {
    expect(paneLayout({ width, insets: NO_INSETS, textScale }).panes).toBe(panes);
  });

  it.each([
    ["the open Duo, turned, keeps two", WINDOWS.duoInner.height, TWO],
    ["an iPad mini keeps one", WINDOWS.tabletSmall.width, ONE],
    ["the narrowest window that still holds two", 696 + SIDE_INSET, TWO],
    ["one point short of that", 695 + SIDE_INSET, ONE],
  ])("beside an 80 pt side inset, %s", (_name, width, panes) => {
    for (const insets of INSETS.slice(1)) {
      expect(paneLayout({ width, insets, textScale: 1 }).panes).toBe(panes);
    }
  });

  // A turned phone with a camera on one side and the home bar's inset on the other.
  it.each([
    ["holds two at the threshold", 696 + 2 * BOTH_INSET, TWO],
    ["holds one a point short", 695 + 2 * BOTH_INSET, ONE],
  ])("beside an inset on both sides, %s", (_name, width, panes) => {
    const insets = { left: BOTH_INSET, right: BOTH_INSET };
    expect(paneLayout({ width, insets, textScale: 1 }).panes).toBe(panes);
  });
});

describe("how two panes share the room", () => {
  it("splits the open Duo in two equal halves, the end taking the odd point", () => {
    expect(paneLayout({ width: 951, insets: NO_INSETS, textScale: 1 })).toEqual({
      panes: TWO,
      lead: 0,
      start: 467,
      gap: PANE_WIDTH.GAP,
      end: 468,
    });
  });

  it("shares only the frame inside a side inset", () => {
    expect(paneLayout({ width: 951, insets: { left: 0, right: 80 }, textScale: 1 })).toEqual({
      panes: TWO,
      lead: 0,
      start: 427,
      gap: PANE_WIDTH.GAP,
      end: 428,
    });
  });

  it("caps both panes on a large tablet and centres them", () => {
    expect(paneLayout({ width: 1376, insets: NO_INSETS, textScale: 1 })).toEqual({
      panes: TWO,
      lead: 140,
      start: PANE_WIDTH.START_MAX,
      gap: PANE_WIDTH.GAP,
      end: EXPANDED_WIDTH.COLUMN,
    });
  });

  it("grows the start pane with the text, up to the column", () => {
    expect(paneLayout({ width: 1376, insets: NO_INSETS, textScale: 1.3 })).toMatchObject({
      start: EXPANDED_WIDTH.COLUMN,
      end: EXPANDED_WIDTH.COLUMN,
      lead: 80,
    });
  });

  // Every window, upright and turned, at every text size, beside no inset or one.
  const ROOMS = WINDOW_ROWS.flatMap((window) =>
    SCALES.flatMap((textScale) => INSETS.map((insets) => ({ ...window, textScale, insets })))
  );

  it.each(ROOMS)(
    "$name $orientation, text x$textScale, insets $insets.left|$insets.right: panes that fit the frame",
    ({ width, insets, textScale }) => {
      const frame = width - insets.left - insets.right;
      const min = PANE_WIDTH.MIN * textScale;
      const layout = paneLayout({ width, insets, textScale });
      if (layout.panes === ONE) {
        expect(frame).toBeLessThan(2 * min + PANE_WIDTH.GAP);
        return;
      }
      const { lead, start, gap, end } = layout;
      [lead, start, gap, end].forEach((value) => expect(Number.isInteger(value)).toBe(true));
      expect(gap).toBe(PANE_WIDTH.GAP);
      expect(start).toBeGreaterThanOrEqual(min);
      expect(end).toBeGreaterThanOrEqual(start);
      expect(start).toBeLessThanOrEqual(
        Math.min(PANE_WIDTH.START_MAX * textScale, EXPANDED_WIDTH.COLUMN)
      );
      expect(end).toBeLessThanOrEqual(EXPANDED_WIDTH.COLUMN);
      expect(lead).toBeGreaterThanOrEqual(0);
      expect(lead + start + gap + end).toBeLessThanOrEqual(frame);
      // The margin left over is shared on both sides.
      expect(Math.abs(frame - (lead + start + gap + end) - lead)).toBeLessThanOrEqual(1);
      // Until the start pane is capped the panes are equal, the gap mid-frame.
      const cap = Math.min(PANE_WIDTH.START_MAX * textScale, EXPANDED_WIDTH.COLUMN);
      if (start < cap) {
        expect(end - start).toBeLessThanOrEqual(1);
        expect(Math.abs(lead + start + gap / 2 - frame / 2)).toBeLessThanOrEqual(1);
      }
    }
  );
});

describe("where the gap lies beside a side inset", () => {
  it("centres it in the frame, not the window", () => {
    const width = WINDOWS.duoInner.height;
    const insets = { left: SIDE_INSET, right: 0 };
    const layout = paneLayout({ width, insets, textScale: 1 });

    // 951 less 80 is 871: 427, the 16 pt gap, 428. The gap's middle sits 435 pt
    // into the frame, 515 pt from the window's left, not on the window's 475.5.
    expect(layout).toEqual({ panes: TWO, lead: 0, start: 427, gap: 16, end: 428 });
  });
});

describe("the pane rule beside the device class", () => {
  const { COMPACT, EXPANDED } = DEVICE_CLASS;
  // Turned phones are compact yet hold two panes: phones are held upright, so
  // those windows are never drawn.
  const TABLE: Record<string, [DeviceClass, typeof ONE | typeof TWO]> = {
    "phone upright": [COMPACT, ONE],
    "phone turned": [COMPACT, TWO],
    "phoneLarge upright": [COMPACT, ONE],
    "phoneLarge turned": [COMPACT, TWO],
    "phoneSmallDisplay upright": [COMPACT, ONE],
    "phoneSmallDisplay turned": [COMPACT, TWO],
    "duoOuter upright": [COMPACT, ONE],
    "duoOuter turned": [COMPACT, ONE],
    "duoInner upright": [EXPANDED, ONE],
    "duoInner turned": [EXPANDED, TWO],
    "duoInnerHalf upright": [COMPACT, ONE],
    "duoInnerHalf turned": [COMPACT, ONE],
    "pixelFold upright": [EXPANDED, TWO],
    "pixelFold turned": [EXPANDED, TWO],
    "pixelProFold upright": [EXPANDED, TWO],
    "pixelProFold turned": [EXPANDED, TWO],
    "foldEmulator upright": [EXPANDED, ONE],
    "foldEmulator turned": [EXPANDED, TWO],
    "tabletSmall upright": [EXPANDED, TWO],
    "tabletSmall turned": [EXPANDED, TWO],
    "tabletLarge upright": [EXPANDED, TWO],
    "tabletLarge turned": [EXPANDED, TWO],
    "tabletLargeTurned upright": [EXPANDED, TWO],
    "tabletLargeTurned turned": [EXPANDED, TWO],
    "tabletAndroid upright": [EXPANDED, TWO],
    "tabletAndroid turned": [EXPANDED, TWO],
    "tabletAndroidShort upright": [EXPANDED, TWO],
    "tabletAndroidShort turned": [EXPANDED, ONE],
    "ipad11 upright": [EXPANDED, TWO],
    "ipad11 turned": [EXPANDED, TWO],
    "ipad13 upright": [EXPANDED, TWO],
    "ipad13 turned": [EXPANDED, TWO],
    "ipad11Half upright": [EXPANDED, ONE],
    "ipad11Half turned": [EXPANDED, TWO],
    "ipad13Half upright": [EXPANDED, ONE],
    "ipad13Half turned": [EXPANDED, TWO],
    "freeForm upright": [COMPACT, TWO],
    "freeForm turned": [COMPACT, ONE],
    "ipadShort upright": [COMPACT, TWO],
    "ipadShort turned": [COMPACT, ONE],
    "duoInnerKeyboard upright": [EXPANDED, ONE],
    "duoInnerKeyboard turned": [EXPANDED, ONE],
    "duoInnerTurnedKeyboard upright": [COMPACT, TWO],
    "duoInnerTurnedKeyboard turned": [COMPACT, ONE],
    "expandedMin upright": [EXPANDED, ONE],
    "expandedMin turned": [EXPANDED, TWO],
    "compactMax upright": [COMPACT, ONE],
    "compactMax turned": [COMPACT, TWO],
  };

  it("names every window", () => {
    expect(Object.keys(TABLE).sort()).toEqual(
      WINDOW_ROWS.map(({ name, orientation }) => `${name} ${orientation}`).sort()
    );
  });

  it.each(WINDOW_ROWS)("$name $orientation", (window) => {
    const panes = paneLayout({ width: window.width, insets: NO_INSETS, textScale: 1 }).panes;
    expect([resolveDeviceClass(window), panes]).toEqual(
      TABLE[`${window.name} ${window.orientation}`]
    );
  });
});

describe("one rule for the pane width", () => {
  const SRC = join(__dirname, "..", "..");
  const OWNERS = ["constants/Panes.ts", "utils/paneLayout.ts"];
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === "__tests__" ? [] : files(path);
      return /\.tsx?$/.test(name) ? [path] : [];
    });

  const IMPORT = /import\s*\{[^}]*\bPANE_WIDTH\b[^}]*\}\s*from\s*"@\/constants\/Panes"/;

  it("lets no other file compare a width with a pane's", () => {
    const readers = files(SRC)
      .filter((path) => path.endsWith("Panes.ts") || IMPORT.test(readFileSync(path, "utf8")))
      .map((path) => relative(SRC, path));
    expect(readers.sort()).toEqual(OWNERS);
  });
});
