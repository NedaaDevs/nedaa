import {
  createTapGate,
  createTouchTap,
  DOUBLE_TAP_GAP_MS,
  shouldAutoHide,
  TAP_MAX_MOVE_PT,
  TAP_MAX_MS,
  TAP_SETTLE_MS,
} from "@/utils/readerGestures";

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

describe("createTapGate", () => {
  const START = 10_000;
  const setup = () => {
    let clockMs = START;
    const gate = createTapGate(() => clockMs);
    return { gate, at: (ms: number) => (clockMs = START + ms) };
  };
  // The second tap of a double tap lands this long after the first.
  const DOUBLE = DOUBLE_TAP_GAP_MS + TAP_MAX_MS;

  it("lets the first tap through", () => {
    const { gate } = setup();
    expect(gate.admit()).toBe(true);
  });

  it("undoes the first tap's toggle with the second tap of a double tap", () => {
    const { gate, at } = setup();
    gate.admit();
    at(DOUBLE - 1);
    expect(gate.admit()).toBe(true);
  });

  it("lets a tap through once the double-tap gap is over", () => {
    const { gate, at } = setup();
    gate.admit();
    at(DOUBLE);
    expect(gate.admit()).toBe(true);
  });

  it("takes a third quick tap as a new tap", () => {
    const { gate, at } = setup();
    gate.admit();
    at(DOUBLE - 2);
    gate.admit();
    at(DOUBLE - 1);
    expect(gate.admit()).toBe(true);
    // Its own second tap then undoes it.
    at(DOUBLE);
    expect(gate.admit()).toBe(true);
  });

  it("leaves the bars alone on a double tap while a page turn settles", () => {
    const { gate, at } = setup();
    gate.settle();
    expect(gate.admit()).toBe(false);
    at(DOUBLE - 1);
    expect(gate.admit()).toBe(false);
  });

  it("holds back a tap while a page turn settles", () => {
    const { gate, at } = setup();
    gate.settle();
    at(TAP_SETTLE_MS - 1);
    expect(gate.admit()).toBe(false);
  });

  it("lets a tap through once the page has settled", () => {
    const { gate, at } = setup();
    gate.settle();
    at(TAP_SETTLE_MS);
    expect(gate.admit()).toBe(true);
  });
});

describe("createTouchTap", () => {
  // Times come from the touch events, stamped by the platform.
  const AT = 1_000;

  it("takes a short, still finger as a tap", () => {
    const tap = createTouchTap();
    tap.down(0, 0, 1, AT);
    expect(tap.up(0, 0, 0, AT + TAP_MAX_MS - 1)).toBe(true);
  });

  it("takes a finger held for the tap time as no tap: a long press", () => {
    const tap = createTouchTap();
    tap.down(0, 0, 1, AT);
    expect(tap.up(0, 0, 0, AT + TAP_MAX_MS)).toBe(false);
  });

  it("times the touch by its events, not by when JS reads them", () => {
    const clock = jest.fn(() => 0);
    const tap = createTouchTap(clock);
    tap.down(0, 0, 1, AT);
    clock.mockReturnValue(10_000);
    expect(tap.up(0, 0, 0, AT + 1)).toBe(true);
  });

  // A stamp that is zero, missing or negative reads the JS clock at both ends,
  // so a hold stays a hold.
  it.each([
    ["zero", 0, 0],
    ["missing", Number.NaN, Number.NaN],
    ["missing on the lift", AT, Number.NaN],
    ["negative on the touch", -1, AT],
  ])("times a %s stamp by the JS clock", (_case, downAt, upAt) => {
    const clock = jest.fn(() => 0);
    const short = createTouchTap(clock);
    short.down(0, 0, 1, downAt);
    clock.mockReturnValue(TAP_MAX_MS - 1);
    expect(short.up(0, 0, 0, upAt)).toBe(true);

    clock.mockReturnValue(0);
    const hold = createTouchTap(clock);
    hold.down(0, 0, 1, downAt);
    clock.mockReturnValue(TAP_MAX_MS);
    expect(hold.up(0, 0, 0, upAt)).toBe(false);
  });

  it("takes a finger that slid the tap distance as no tap, even back home", () => {
    const tap = createTouchTap();
    tap.down(0, 0, 1, AT);
    tap.move(TAP_MAX_MOVE_PT, 0);
    tap.move(0, 0);
    expect(tap.up(0, 0, 0, AT)).toBe(false);
  });

  it("takes a lift the tap distance away as no tap: a flick", () => {
    const tap = createTouchTap();
    tap.down(0, 0, 1, AT);
    expect(tap.up(0, TAP_MAX_MOVE_PT, 0, AT)).toBe(false);
  });

  it("takes two fingers as no tap, and judges only the last lift", () => {
    const tap = createTouchTap();
    tap.down(0, 0, 1, AT);
    tap.down(0, 0, 2, AT);
    expect(tap.up(0, 0, 1, AT)).toBeUndefined();
    expect(tap.up(0, 0, 0, AT)).toBe(false);
  });

  it("takes two fingers that lift together as no tap", () => {
    const tap = createTouchTap();
    tap.down(0, 0, 1, AT);
    tap.down(0, 0, 2, AT);
    expect(tap.up(0, 0, 0, AT)).toBe(false);
  });

  it("takes a cancelled touch as no tap; the next touch is a tap again", () => {
    const tap = createTouchTap();
    tap.down(0, 0, 1, AT);
    tap.cancel();
    expect(tap.up(0, 0, 0, AT)).toBe(false);
    tap.down(0, 0, 1, AT);
    expect(tap.up(0, 0, 0, AT)).toBe(true);
  });
});
