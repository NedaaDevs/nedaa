import { RINGING_HALO, RINGING_MAX_WIDTH, RINGING_TYPE } from "@/constants/AlarmRinging";
import { PANES } from "@/constants/Panes";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { WINDOW_ROWS, WINDOWS, type WindowSize } from "@/test-helpers/window";
import { alarmLarge } from "@/utils/alarmLarge";
import { bigSkyColumn, GUTTERS } from "@/utils/bigSky";
import { paneLayout } from "@/utils/paneLayout";

const TEXT_SCALES = Object.values(TEXT_SIZE_MULTIPLIERS);
const LARGE_WINDOWS = [WINDOWS.duoInner, WINDOWS.ipad11, WINDOWS.ipad13];
/** The open Duo's side insets, turned. */
const DUO_INSET = 84;

/** "12:45" and its "AM", in ems of IBM Plex Sans SemiBold. */
const WIDEST_TIME = 2.72;
const PERIOD_WIDTH = 1.49;
const PERIOD_SIZE = 22;
const TIME_GAP = 8;
/** React Native's largest `adjustsFontSizeToFit` result on iOS. */
const FIT_CAP = 96;

/** An Android fold's status and navigation bars. */
const FOLD_BARS = 56;
/** What Fajr's call, a task's controls and their padding take on it, at the least and most text. */
const CONTROLS = { least: 410, most: 447 };

const timeSize = ({ time, text }: { time: number; text: number }) =>
  Math.round(RINGING_TYPE.TIME.fontSize * time * text * 100) / 100;
/** "12:45 AM" as a phone draws it, fitted to its room in the ring. */
const PHONE_TIME = (RINGING_HALO.TIME_WIDTH - TIME_GAP - PERIOD_WIDTH * PERIOD_SIZE) / WIDEST_TIME;

const turned = ({ width, height }: WindowSize): WindowSize => ({ width: height, height: width });
const given = (window: WindowSize, { textScale = 1, folded = false, inset = 0, bars = 0 } = {}) => {
  const room = { window, frame: window.width - inset, textScale, folded };
  const panes = paneLayout({ width: window.width, insets: { left: inset, right: 0 }, textScale });
  return { room, panes, large: alarmLarge(room, panes, window.height - bars) };
};
const large = (...args: Parameters<typeof given>) => {
  const found = given(...args).large;
  if (!found) throw new Error("no large layout");
  return found;
};

describe("alarmLarge", () => {
  it.each(WINDOW_ROWS)("takes Today's large windows: $name $orientation", (window) => {
    const { room, large: found } = given(window);
    expect(found === null).toBe(bigSkyColumn(room) === null);
  });

  it("keeps the large sizes at every text size", () => {
    for (const window of LARGE_WINDOWS.flatMap((shape) => [shape, turned(shape)])) {
      for (const textScale of TEXT_SCALES) {
        expect(given(window, { textScale }).large).not.toBeNull();
      }
    }
  });

  it("stacks a turned window again where larger text leaves no room for two panes", () => {
    const beside = (window: WindowSize, inset: number) =>
      TEXT_SCALES.map((textScale) => large(window, { textScale, inset }).beside);
    expect(beside(turned(WINDOWS.duoInner), DUO_INSET)).toEqual([true, true, false, false]);
    expect(beside(turned(WINDOWS.ipad13), 0)).toEqual([true, true, true, true]);
  });

  it.each([WINDOWS.pixelFold, WINDOWS.foldEmulator, WINDOWS.pixelProFold, WINDOWS.ipad11])(
    "leaves the ring its room over the call and the controls in $width x $height",
    (window) => {
      for (const textScale of TEXT_SCALES) {
        const ring = RINGING_HALO.SIZE * large(window, { textScale, bars: FOLD_BARS }).ring;
        const taken = CONTROLS.least + (CONTROLS.most - CONTROLS.least) * ((textScale - 1) / 0.5);
        const room = window.height - FOLD_BARS - taken;
        expect(ring).toBeLessThanOrEqual(Math.max(room, RINGING_HALO.SIZE));
      }
    }
  );

  it("keeps the phone's layout on a bent fold", () => {
    expect(given(WINDOWS.duoInner, { folded: true }).large).toBeNull();
  });

  it("stacks an upright window and sets the ring beside the controls in a wide one", () => {
    for (const window of LARGE_WINDOWS) {
      expect(large(window).beside).toBe(false);
      expect(large(turned(window)).beside).toBe(true);
    }
  });

  it("grows the ring, the time and the boards on an iPad and an open Duo", () => {
    for (const window of LARGE_WINDOWS) {
      for (const shape of [window, turned(window)]) {
        const inset = shape.width === WINDOWS.duoInner.height ? DUO_INSET : 0;
        const found = large(shape, { inset });
        expect(found.ring).toBeGreaterThan(1.1);
        expect(timeSize(found)).toBeGreaterThanOrEqual(PHONE_TIME);
        if (shape.height > WINDOWS.duoInner.width) expect(found.board).toBeGreaterThan(1.1);
        if (!found.beside) expect(found.column).toBeGreaterThan(RINGING_MAX_WIDTH);
      }
    }
  });

  it.each(WINDOW_ROWS)("never draws smaller than a phone: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const found = given(window, { textScale }).large;
      if (!found) continue;
      expect(found.ring).toBeGreaterThanOrEqual(1);
      expect(timeSize(found)).toBeGreaterThanOrEqual(PHONE_TIME);
      expect(found.board).toBeGreaterThanOrEqual(1);
      expect(found.boardText).toBeGreaterThanOrEqual(textScale);
    }
  });

  it.each(WINDOW_ROWS)(
    "keeps the ring in its pane at full breath: $name $orientation",
    (window) => {
      for (const textScale of TEXT_SCALES) {
        const { room, panes, large: found } = given(window, { textScale });
        if (!found) continue;
        const pane = found.beside && panes.panes === PANES.TWO ? panes.start : room.frame;
        // A phone's ring may pass the gutters, never the pane.
        const most = found.ring > 1 ? pane - GUTTERS : pane;
        expect(RINGING_HALO.SIZE * found.ring * RINGING_HALO.SCALE).toBeLessThanOrEqual(most);
        expect(found.column).toBeLessThanOrEqual(room.frame);
      }
    }
  );

  it.each(WINDOW_ROWS)("keeps the words inside the ring: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const found = given(window, { textScale }).large;
      if (!found) continue;
      const radius = (RINGING_HALO.SIZE * found.ring) / 2;
      const time = RINGING_TYPE.TIME.lineHeight * found.time * found.text;
      // "Prayer alarm": about 110 wide and 27 tall at the base size.
      const label = { half: 55 * found.text, height: 27 * found.text };
      const top = (label.height + RINGING_TYPE.NAME.lineHeight * found.text + time) / 2;
      expect(Math.hypot(label.half, top)).toBeLessThanOrEqual(radius);
    }
  });

  it.each(WINDOW_ROWS)("draws the widest time at its size: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const found = given(window, { textScale }).large;
      if (!found) continue;
      const size = timeSize(found);
      const room =
        RINGING_HALO.TIME_WIDTH * found.ring - TIME_GAP - PERIOD_WIDTH * PERIOD_SIZE * found.text;
      const fitted = room / WIDEST_TIME;
      // A time that has to shrink is drawn no larger than the cap, in a box sized for more.
      expect(size <= fitted || fitted <= FIT_CAP).toBe(true);
    }
  });

  it("keeps a phone's board beside the ring where the window is short", () => {
    expect(large(turned(WINDOWS.duoInner), { inset: DUO_INSET }).board).toBe(1);
    const [short, tall] = [WINDOWS.ipad11, WINDOWS.ipad13].map((w) => large(turned(w)).board);
    expect(short).toBeLessThan(tall);
    // A taskbar takes the height a grown board would need.
    expect(large({ width: 1280, height: 800 }, { bars: 88 }).board).toBe(1);
  });

  it.each(WINDOW_ROWS)("keeps a snooze's count in its column: $name $orientation", (window) => {
    for (const textScale of TEXT_SCALES) {
      const { room, panes, large: found } = given(window, { textScale });
      if (!found) continue;
      const pane = found.beside && panes.panes === PANES.TWO ? panes.start : room.frame;
      const count = RINGING_TYPE.COUNT.fontSize * found.text * WIDEST_TIME;
      expect(count).toBeLessThanOrEqual(Math.min(pane, found.column) - GUTTERS);
    }
  });

  it("grows the words with the text size, as far as the ring has room", () => {
    const at = (textScale: number) => large(WINDOWS.ipad13, { textScale }).text;
    expect(at(1.15)).toBeGreaterThan(at(1));
    expect(at(1.5)).toBeGreaterThanOrEqual(at(1.15));
  });
});
