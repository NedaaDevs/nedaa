import { createTapWatch, isCleanTap, shouldAutoHide } from "@/utils/readerGestures";

const clean = { movedPt: 0, durationMs: 100, msSinceSettle: 1000 };

describe("isCleanTap", () => {
  it("takes a short, still tap well after the page settled", () => {
    expect(isCleanTap(clean)).toBe(true);
  });

  it("allows movement just under 10 pt and refuses 10 pt", () => {
    expect(isCleanTap({ ...clean, movedPt: 9.9 })).toBe(true);
    expect(isCleanTap({ ...clean, movedPt: 10 })).toBe(false);
  });

  it("allows 249 ms and refuses 250 ms", () => {
    expect(isCleanTap({ ...clean, durationMs: 249 })).toBe(true);
    expect(isCleanTap({ ...clean, durationMs: 250 })).toBe(false);
  });

  it("refuses 299 ms after a page settles and allows 300 ms", () => {
    expect(isCleanTap({ ...clean, msSinceSettle: 299 })).toBe(false);
    expect(isCleanTap({ ...clean, msSinceSettle: 300 })).toBe(true);
  });

  it("never takes a long-press, however still", () => {
    expect(isCleanTap({ ...clean, durationMs: 500 })).toBe(false);
    expect(isCleanTap({ ...clean, durationMs: 2000 })).toBe(false);
  });
});

const free = {
  sheetOpen: false,
  sliding: false,
  screenReader: false,
};

describe("shouldAutoHide", () => {
  it("hides with nothing holding it", () => {
    expect(shouldAutoHide(free)).toBe(true);
  });

  it("stays while a sheet is open", () => {
    expect(shouldAutoHide({ ...free, sheetOpen: true })).toBe(false);
  });

  it("stays while the slider is held", () => {
    expect(shouldAutoHide({ ...free, sliding: true })).toBe(false);
  });

  it("stays while a screen reader is on", () => {
    expect(shouldAutoHide({ ...free, screenReader: true })).toBe(false);
  });
});

describe("createTapWatch", () => {
  const SETTLED = 1000;

  const watchAt = () => {
    let now = 0;
    const watch = createTapWatch(() => now);
    watch.settle();
    now = SETTLED;
    return { watch, tick: (ms: number) => (now += ms) };
  };

  it("calls a short, still touch a clean tap", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 1);
    tick(80);
    watch.up(12, 11);

    expect(watch.tap()).toBe(true);
  });

  it("refuses a touch that wandered away and back", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 1);
    watch.move(40, 10, 1);
    tick(80);
    watch.up(10, 10);

    expect(watch.tap()).toBe(false);
  });

  it("refuses a touch of two fingers", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 2);
    tick(80);
    watch.up(10, 10);

    expect(watch.tap()).toBe(false);
  });

  it("refuses a long press", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 1);
    tick(250);
    watch.up(10, 10);

    expect(watch.tap()).toBe(false);
  });

  it("refuses a tap just after a page settled", () => {
    let now = 0;
    const watch = createTapWatch(() => now);
    watch.settle();
    now = 299;
    watch.down(10, 10, 1);
    watch.up(10, 10);

    expect(watch.tap()).toBe(false);
  });

  it("holds a tap reported before the finger lifts and decides it on lift", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 1);

    expect(watch.tap()).toBeUndefined();
    tick(80);
    expect(watch.up(10, 10)).toBe(true);
  });

  it("decides nothing on a lift with no tap waiting", () => {
    const { watch } = watchAt();
    watch.down(10, 10, 1);

    expect(watch.up(10, 10)).toBeUndefined();
  });

  it("forgets a cancelled touch", () => {
    const { watch } = watchAt();
    watch.down(10, 10, 1);
    watch.tap();
    watch.cancel();

    expect(watch.up(10, 10)).toBeUndefined();
    expect(watch.tap()).toBe(false);
  });

  it("decides each touch once, so a second report of it does nothing", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 1);
    tick(80);
    watch.up(10, 10);

    expect(watch.tap()).toBe(true);
    expect(watch.tap()).toBe(false);
  });

  it("decides a tap held for the lift once", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 1);
    watch.tap();
    tick(80);
    expect(watch.up(10, 10)).toBe(true);

    expect(watch.tap()).toBe(false);
  });

  it("takes no tap that came with no touch", () => {
    const { watch } = watchAt();
    expect(watch.tap()).toBe(false);
  });

  it("refuses a touch that grows a second finger", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 1);
    watch.move(10, 10, 2);
    tick(80);
    watch.up(10, 10);

    expect(watch.tap()).toBe(false);
  });

  it("refuses on lift a held tap that wandered", () => {
    const { watch, tick } = watchAt();
    watch.down(10, 10, 1);
    watch.tap();
    watch.move(40, 10, 1);
    tick(80);

    expect(watch.up(10, 10)).toBe(false);
  });
});
