import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { FOLD_AXIS } from "@/constants/Fold";
import { PANES, PANE_WIDTH } from "@/constants/Panes";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { AppDirection } from "@/enums/app";
import { DEVICE_CLASS, resolveDeviceClass, type DeviceClass } from "@/hooks/useDeviceClass";
import { WINDOWS, WINDOW_ROWS } from "@/test-helpers/window";
import { narrowestPane, paneLayout, paneReach } from "@/utils/paneLayout";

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

describe("where the gap lies on a fold", () => {
  const TURNED_DUO = WINDOWS.duoInner.height;
  /** The half-open Duo's fold, 40 pt wide, from its left edge. */
  const DUO_FOLD = { axis: FOLD_AXIS.VERTICAL, start: 455.5, size: 40 };

  it("makes the fold the gap between equal panes", () => {
    const layout = paneLayout({
      width: TURNED_DUO,
      insets: NO_INSETS,
      textScale: 1,
      fold: DUO_FOLD,
    });
    expect(layout).toEqual({
      panes: TWO,
      lead: 0,
      start: 455.5,
      gap: 40,
      end: 455.5,
      onFold: true,
    });
  });

  it("keeps both panes as wide as the narrower side of a fold off the middle", () => {
    const fold = { axis: FOLD_AXIS.VERTICAL, start: 400, size: 30 };
    const layout = paneLayout({ width: 841, insets: NO_INSETS, textScale: 1, fold });
    expect(layout).toMatchObject({ panes: TWO, lead: 0, start: 400, gap: 30, end: 400 });
  });

  it("lets the panes grow past the start's usual widest", () => {
    const fold = { axis: FOLD_AXIS.VERTICAL, start: 540, size: 20 };
    const layout = paneLayout({ width: 1100, insets: NO_INSETS, textScale: 1, fold });
    expect(layout).toMatchObject({ panes: TWO, lead: 0, start: 540, gap: 20, end: 540 });
  });

  it("widens a fold narrower than the gap to the gap, around the fold", () => {
    const fold = { axis: FOLD_AXIS.VERTICAL, start: 400, size: 0 };
    const layout = paneLayout({ width: 841, insets: NO_INSETS, textScale: 1, fold });
    expect(layout).toMatchObject({
      panes: TWO,
      lead: 0,
      start: 392,
      gap: PANE_WIDTH.GAP,
      end: 392,
    });
  });

  it("measures the fold from the frame, inside a side inset", () => {
    // The frame-relative fold: 455.5 from the window's left, less the 80 pt inset.
    const fold = { ...DUO_FOLD, start: DUO_FOLD.start - SIDE_INSET };
    const layout = paneLayout({
      width: TURNED_DUO,
      insets: { left: SIDE_INSET, right: 0 },
      textScale: 1,
      fold,
    });
    expect(layout).toMatchObject({ panes: TWO, lead: 0, start: 375.5, gap: 40, end: 375.5 });
  });

  it.each([
    ["after it", 841, { start: 300, size: 20 }, { lead: 320, width: 521 }],
    ["before it", 841, { start: 521, size: 20 }, { lead: 0, width: 521 }],
    // A 70 per cent split window on the half-open Android foldable.
    ["before it in a split window", 471, { start: 336.5, size: 0 }, { lead: 0, width: 328.5 }],
    [
      "after a middle fold too tight for two",
      655,
      { start: 327.5, size: 0 },
      { lead: 335.5, width: 319.5 },
    ],
  ])("keeps one pane to the wider side, %s", (_name, width, band, side) => {
    const fold = { axis: FOLD_AXIS.VERTICAL, ...band };
    for (const textScale of SCALES) {
      expect(paneLayout({ width, insets: NO_INSETS, textScale, fold })).toEqual({
        panes: ONE,
        ...side,
      });
    }
  });

  // Each window with the fold its device reports, or one down its middle.
  const middle = (width: number, size: number) => ({
    axis: FOLD_AXIS.VERTICAL,
    start: (width - size) / 2,
    size,
  });
  it.each([
    ["the Android emulator, half open", 673.5, { ...DUO_FOLD, start: 336.8, size: 0.4 }, 1, TWO],
    ["the same at large text", 673.5, { ...DUO_FOLD, start: 336.8, size: 0.4 }, 1.15, TWO],
    ["a Pixel Fold", 701, middle(701, 0), 1, TWO],
    ["a Pixel Pro Fold", 852, middle(852, 0), 1, TWO],
    ["the turned Duo", TURNED_DUO, DUO_FOLD, 1, TWO],
    ["two narrowest phones and the gap", 656, middle(656, 16), 1, TWO],
    ["one point less", 655, middle(655, 16), 1, ONE],
  ])("decides by the narrowest phone: %s", (_name, width, fold, textScale, panes) => {
    const layout = paneLayout({ width, insets: NO_INSETS, textScale, fold });
    expect(layout.panes).toBe(panes);
    if (layout.panes === ONE) return;
    // The fold lies inside the gap, and each side is a phone's width.
    expect(layout.start).toBeLessThanOrEqual(fold.start);
    expect(layout.start + layout.gap).toBeGreaterThanOrEqual(fold.start + fold.size);
    expect(Math.min(layout.start, layout.end)).toBeGreaterThanOrEqual(PANE_WIDTH.FOLD_MIN);
  });

  it("asks more room of a flat window than of a fold", () => {
    expect(paneLayout({ width: 673.5, insets: NO_INSETS, textScale: 1 }).panes).toBe(ONE);
  });

  // A horizontal fold, or none, leaves the panes exactly as they are without one.
  const ROOMS = WINDOW_ROWS.flatMap((window) =>
    SCALES.flatMap((textScale) => INSETS.map((insets) => ({ ...window, textScale, insets })))
  );

  it.each(ROOMS)(
    "$name $orientation, text x$textScale, insets $insets.left|$insets.right: a horizontal fold changes nothing",
    ({ width, height, insets, textScale }) => {
      const fold = { axis: FOLD_AXIS.HORIZONTAL, start: height / 2 - 20, size: 40 };
      expect(paneLayout({ width, insets, textScale, fold })).toEqual(
        paneLayout({ width, insets, textScale })
      );
      expect(paneLayout({ width, insets, textScale, fold: undefined })).toEqual(
        paneLayout({ width, insets, textScale })
      );
    }
  );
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

describe("the widths a sheet shares with the panes", () => {
  it.each([1, 1.16, 1.5])("splits a window at two narrowest panes, text x%s", (textScale) => {
    const width = 2 * narrowestPane(textScale) + PANE_WIDTH.GAP;
    const panesAt = (at: number) => paneLayout({ width: at, insets: NO_INSETS, textScale }).panes;
    expect([panesAt(width), panesAt(width - 1)]).toEqual([PANES.TWO, PANES.ONE]);
  });

  it.each([
    [0, 16],
    [0.4, 16],
    [40, 20],
  ])("keeps a sheet clear of a fold of %s", (foldSize, reach) => {
    expect(paneReach(foldSize)).toBe(reach);
  });

  it("measures a sheet of default text, off a fold, when told nothing", () => {
    expect([narrowestPane(), paneReach()]).toEqual([narrowestPane(1), paneReach(0)]);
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

describe("the rule on any vertical fold", () => {
  /** Where a fold crosses the window, as a share of its width, and how wide it is. */
  const AT = [0.2, 0.35, 0.45, 0.5, 0.55, 0.7];
  const SIZES = [0, 8, 26, 40];
  const DIRECTIONS = [AppDirection.LTR, AppDirection.RTL];

  /** A physical band, its frame-relative form as the reader gives it, and the room. */
  const ROWS = WINDOW_ROWS.flatMap(({ name, orientation, width }) =>
    AT.flatMap((at) =>
      SIZES.flatMap((size) =>
        INSETS.flatMap((insets) =>
          DIRECTIONS.flatMap((direction) => {
            const x = Math.round(width * at * 2) / 2;
            const frame = width - insets.left - insets.right;
            const start =
              direction === AppDirection.LTR ? x - insets.left : width - insets.right - x - size;
            // The reader gives a screen no fold outside its frame.
            if (start <= 0 || start + size >= frame) return [];
            return [{ name, orientation, width, x, size, insets, direction, frame, start }];
          })
        )
      )
    )
  );

  it.each(SCALES)("holds at text x%d", (textScale) => {
    expect(ROWS.length).toBeGreaterThan(1000);
    for (const row of ROWS) {
      const { width, x, size, insets, direction, frame, start } = row;
      const fold = { axis: FOLD_AXIS.VERTICAL, start, size };
      const layout = paneLayout({ width, insets, textScale, fold });
      const min = PANE_WIDTH.FOLD_MIN;
      const widen = Math.max(0, PANE_WIDTH.GAP - size) / 2;
      const roomy = start - widen >= min && frame - start - size - widen >= min;
      const where = { ...row, textScale };

      expect({ where, panes: layout.panes }).toEqual({ where, panes: roomy ? TWO : ONE });
      if (layout.panes === ONE) {
        // Wholly on one side of the fold.
        const clear = layout.lead + layout.width <= start || layout.lead >= start + size;
        expect({ where, clear }).toEqual({ where, clear: true });
        continue;
      }
      expect({ where, end: layout.end }).toEqual({ where, end: layout.start });
      const used = layout.lead + layout.start + layout.gap + layout.end;
      expect({ where, fits: layout.lead >= 0 && used <= frame }).toEqual({ where, fits: true });
      // The gap, back on the window, covers the band the device reported.
      const gapLeft =
        direction === AppDirection.LTR
          ? insets.left + layout.lead + layout.start
          : width - insets.right - layout.lead - layout.start - layout.gap;
      expect({ where, covers: gapLeft <= x && x + size <= gapLeft + layout.gap }).toEqual({
        where,
        covers: true,
      });
    }
  });
});

describe("the half-open devices", () => {
  /** The camera strip beside the Duo's open display. */
  const STRIP = 84;
  const STRIPS = [NO_INSETS, { left: STRIP, right: 0 }, { left: 0, right: STRIP }];
  const DIRECTIONS = [AppDirection.LTR, AppDirection.RTL];
  const TEXT = [1, 1.16, 1.3, 1.5];

  /** Vertical folds, from the window's left. */
  const FOLDED = [
    { name: "turned Duo", width: 951, x: 455.5, size: 40, strips: STRIPS },
    { name: "Android foldable", width: 673.5, x: 336.8, size: 0.4, strips: [NO_INSETS] },
  ];
  const ROWS = FOLDED.flatMap(({ strips, ...device }) =>
    strips.flatMap((insets) =>
      DIRECTIONS.flatMap((direction) =>
        TEXT.map((textScale) => ({ ...device, insets, direction, textScale }))
      )
    )
  );

  it.each(ROWS)(
    "$name, insets $insets.left|$insets.right, $direction, text x$textScale: equal panes off the fold",
    ({ width, x, size, insets, direction, textScale }) => {
      const ltr = direction === AppDirection.LTR;
      const start = ltr ? x - insets.left : width - insets.right - x - size;
      const fold = { axis: FOLD_AXIS.VERTICAL, start, size };
      const layout = paneLayout({ width, insets, textScale, fold });
      if (layout.panes !== TWO) throw new Error("two panes expected");

      expect(layout.start).toBe(layout.end);
      const near = layout.lead;
      const far = near + layout.start + layout.gap;
      const onWindow = (from: number) =>
        ltr ? insets.left + from : width - insets.right - from - layout.start;
      const [left, right] = [onWindow(near), onWindow(far)].sort((a, b) => a - b);
      expect(left).toBeGreaterThanOrEqual(insets.left);
      expect(left + layout.start).toBeLessThanOrEqual(x);
      expect(right).toBeGreaterThanOrEqual(x + size);
      expect(right + layout.end).toBeLessThanOrEqual(width - insets.right);
      // Both stand the same way off the fold's middle, so neither crosses it.
      const middle = x + size / 2;
      expect(middle - (left + layout.start)).toBeCloseTo(right - middle);
    }
  );

  // Upright the Duo folds across, a turned Android foldable too; a tablet never folds.
  it.each(
    [
      { name: "upright Duo", width: 669, height: 951, folds: true },
      { name: "turned Android foldable", width: 841, height: 673.5, folds: true },
      { name: "tablet", width: 834, height: 1210, folds: false },
      { name: "turned tablet", width: 1210, height: 834, folds: false },
    ].flatMap((window) =>
      STRIPS.flatMap((insets) => TEXT.map((textScale) => ({ ...window, insets, textScale })))
    )
  )(
    "$name, insets $insets.left|$insets.right, text x$textScale: panes as when open",
    ({ width, height, folds, insets, textScale }) => {
      const fold = folds
        ? { axis: FOLD_AXIS.HORIZONTAL, start: height / 2 - 20, size: 40 }
        : undefined;
      const layout = paneLayout({ width, insets, textScale, fold });
      expect(layout).toEqual(paneLayout({ width, insets, textScale }));
      if (layout.panes === TWO) return expect(layout.onFold).toBeUndefined();
      const frame = width - insets.left - insets.right;
      expect(layout).toEqual({ panes: ONE, lead: 0, width: frame });
    }
  );
});
