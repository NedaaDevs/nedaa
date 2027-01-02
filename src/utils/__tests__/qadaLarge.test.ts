import { PANES } from "@/constants/Panes";
import { QADA_LARGE } from "@/constants/QadaLarge";
import { bigSky, GUTTERS } from "@/utils/bigSky";
import { paneLayout } from "@/utils/paneLayout";
import { qadaLarge, showsQadaLedger } from "@/utils/qadaLarge";
import { PHONE, WINDOW_ROWS, WINDOWS } from "@/test-helpers/window";

const TEXT_SCALES = [0.85, 1, 1.15, 1.3, 1.6];
type Window = { width: number; height: number };
const turned = ({ width, height }: Window): Window => ({ width: height, height: width });
const room = (window: Window, textScale = 1, folded = false) => ({
  window,
  frame: window.width,
  textScale,
  folded,
});
const panesOf = ({ width }: Window, textScale = 1) =>
  paneLayout({ width, insets: { left: 0, right: 0 }, textScale });

describe("qadaLarge", () => {
  it.each(WINDOW_ROWS)("takes the same windows as Today: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const given = room(window, textScale);
      expect(qadaLarge(given) === null).toBe(bigSky(given) === null);
    }
  });

  it("keeps the two panes on a bent fold", () => {
    expect(qadaLarge(room(WINDOWS.duoInner, 1, true))).toBeNull();
  });

  it("stacks the ledger under the counter on an upright window, and only there", () => {
    for (const window of [WINDOWS.ipad13, WINDOWS.ipad11, WINDOWS.duoInner, WINDOWS.tabletSmall]) {
      expect(qadaLarge(room(window))?.stack).not.toBeNull();
      expect(qadaLarge(room(turned(window)))?.stack).toBeNull();
    }
  });

  it.each(WINDOW_ROWS)("draws the ledger in one place or the other: $name", (window) => {
    for (const textScale of TEXT_SCALES) {
      const large = qadaLarge(room(window, textScale));
      if (!large || large.stack) continue;
      expect(panesOf(window, textScale).panes).toBe(PANES.TWO);
    }
  });

  it.each(WINDOW_ROWS)("never draws text under the reader's own size: $name", (window) => {
    for (const textScale of TEXT_SCALES) {
      const large = qadaLarge(room(window, textScale));
      if (!large) continue;
      expect(large.text).toBeGreaterThanOrEqual(textScale);
      expect(large.text).toBeLessThanOrEqual(textScale * QADA_LARGE.scale);
    }
  });

  it.each(WINDOW_ROWS)("fits the button and the figure side by side: $name", (window) => {
    for (const textScale of TEXT_SCALES) {
      const large = qadaLarge(room(window, textScale));
      if (!large?.stack) continue;
      const { action, column } = large.stack;
      // The longest label draws about 200 points wide at the base size, in 48 of padding.
      expect(action).toBeGreaterThanOrEqual(200 * large.text + 48 - 1);
      const used =
        action + QADA_LARGE.gap + QADA_LARGE.digit.least * QADA_LARGE.digit.share * large.figure;
      expect(used).toBeLessThanOrEqual(column - GUTTERS);
    }
  });

  it.each(WINDOW_ROWS)(
    "draws every digit of a long count in the counter's width: $name",
    (window) => {
      for (const textScale of TEXT_SCALES) {
        const given = room(window, textScale);
        const panes = panesOf(window, textScale);
        for (const digits of [1, 2, 3, 4, 5]) {
          const large = qadaLarge(given, digits);
          if (!large) continue;
          const pane = panes.panes === PANES.TWO ? panes.start - GUTTERS : 0;
          const width = large.stack?.counter ?? pane;
          expect(large.figure).toBeLessThanOrEqual(width / (QADA_LARGE.digit.share * digits));
        }
      }
    }
  );

  it("keeps the figure's size from two digits to one", () => {
    const given = room(WINDOWS.duoInner);
    expect(qadaLarge(given, 1)).toEqual(qadaLarge(given, 2));
  });

  it("draws the open Duo's figure smaller turned than upright, and an iPad's largest", () => {
    const upright = qadaLarge(room(WINDOWS.duoInner))?.figure ?? 0;
    const wide = qadaLarge(room(turned(WINDOWS.duoInner)))?.figure ?? 0;
    expect(wide).toBeLessThan(upright);
    expect(qadaLarge(room(WINDOWS.ipad13))?.figure).toBe(QADA_LARGE.figure.most);
  });
});

describe("showsQadaLedger", () => {
  it.each(WINDOW_ROWS)("is true wherever a pane or the stack holds it: $name", (window) => {
    for (const textScale of TEXT_SCALES) {
      const given = room(window, textScale);
      const panes = panesOf(window, textScale);
      expect(showsQadaLedger(panes, qadaLarge(given))).toBe(
        panes.panes === PANES.TWO || qadaLarge(given) !== null
      );
    }
  });

  it("is false on a phone", () => {
    expect(showsQadaLedger(panesOf(PHONE), qadaLarge(room(PHONE)))).toBe(false);
  });
});
