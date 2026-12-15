// A tap toggles the floating bars only when short, still and clear of a page
// settling; the bars hide by themselves unless something holds them.

export const TAP_MAX_MOVE_PT = 10;
export const TAP_MAX_MS = 250;
export const TAP_SETTLE_MS = 300;
// The most time between the two taps of a double tap.
export const DOUBLE_TAP_GAP_MS = 300;

/** Where on an engine page a tap lands: the page itself, its head or foot. */
export const PAGE_TAP_PART = { BODY: "body", HEAD: "head", FOOT: "foot" } as const;
export type PageTapPart = (typeof PAGE_TAP_PART)[keyof typeof PAGE_TAP_PART];
export const CHROME_HIDE_AFTER_MS = 4000;

// The hide timer runs for CHROME_HIDE_AFTER_MS; these hold the bars past it.
export type ChromeHold = {
  sheetOpen: boolean;
  sliding: boolean;
  screenReader: boolean;
};

export const shouldAutoHide = ({ sheetOpen, sliding, screenReader }: ChromeHold): boolean =>
  !sheetOpen && !sliding && !screenReader;

// A double tap's second lift comes within the gap plus one tap's length.
const DOUBLE_TAP_WINDOW_MS = DOUBLE_TAP_GAP_MS + TAP_MAX_MS;

/** Decides which of a page's taps may toggle the bars. */
export type TapGate = {
  /** Called as a page comes to rest. */
  settle: () => void;
  /** Called as a tap ends: whether it toggles the bars. */
  admit: () => boolean;
};

const NO_TAP = { at: Number.NEGATIVE_INFINITY, toggled: false };

export const createTapGate = (clock: () => number = Date.now): TapGate => {
  let settledAt = Number.NEGATIVE_INFINITY;
  let last = NO_TAP;
  return {
    settle: () => {
      settledAt = clock();
    },
    admit: () => {
      const at = clock();
      // A double tap fits the page, and its second tap undoes the first's
      // toggle. The gate admits a second tap aimed at bars the first showed;
      // FullChrome keeps them up.
      if (at - last.at < DOUBLE_TAP_WINDOW_MS) {
        const undo = last.toggled;
        last = NO_TAP;
        return undo;
      }
      last = { at, toggled: at - settledAt >= TAP_SETTLE_MS };
      return last.toggled;
    },
  };
};

/** One frame at 60 Hz: a laid-out view's first draw lands within it. */
export const ONE_FRAME_MS = 17;

/** A page tap's down and lift, by the stamps their touch events carry. */
export type PageTouch = { downAt: number; upAt: number };
/** Told of a page tap; a tap without touch events brings no stamps. */
export type PageTapHandler = (touch?: PageTouch) => void;

const stampOk = (at: number | undefined): at is number =>
  at !== undefined && Number.isFinite(at) && at > 0;

/** Bars a tap has shown, and the touches meant for them. */
export type Arrival = {
  /** The bars show, on a lift stamped `at` where the event has a stamp. */
  start: (at?: number) => void;
  /** The bars are laid out. */
  land: () => void;
  /** The bars are gone: no touch is meant for them. */
  end: () => void;
  /** Whether a touch that went down stamped `at` was aimed at the bars. */
  meantForBars: (at?: number) => boolean;
};

// A touch goes by its own stamp: down within `boundMs` of the showing lift,
// it was aimed at the bars, whenever its event is handled. Without both
// stamps, the bars count as arriving until their layout or `boundMs`.
export const createArrival = (boundMs: number): Arrival => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let shownAt: number | null = null;
  const land = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  return {
    start: (at) => {
      land();
      shownAt = stampOk(at) ? at : null;
      timer = setTimeout(land, boundMs);
    },
    land,
    end: () => {
      land();
      shownAt = null;
    },
    meantForBars: (at) =>
      shownAt !== null && stampOk(at) ? at >= shownAt && at - shownAt < boundMs : timer !== null,
  };
};

/** Judges a page touch from RN's raw touch events. */
export type TouchTap = {
  down: (x: number, y: number, fingers: number, at: number) => void;
  move: (x: number, y: number) => void;
  /** Whether the touch was a tap, once its last finger lifts. */
  up: (x: number, y: number, fingersLeft: number, at: number) => boolean | undefined;
  cancel: () => void;
};

// A tap is one finger, short and still. Drags, swipes, pinches and presses
// all fail it, so it needs no word from the recognizers that took them.
// Times are the events' own stamps: a busy JS thread reads them late.
// Without a positive stamp at both ends, both ends read `clock` instead.
export const createTouchTap = (clock: () => number = Date.now): TouchTap => {
  let start = { x: 0, y: 0, at: 0, read: 0 };
  let clean = false;
  const still = (x: number, y: number) => Math.hypot(x - start.x, y - start.y) < TAP_MAX_MOVE_PT;
  return {
    down: (x, y, fingers, at) => {
      if (fingers > 1) {
        clean = false;
        return;
      }
      start = { x, y, at, read: clock() };
      clean = true;
    },
    move: (x, y) => {
      clean = clean && still(x, y);
    },
    up: (x, y, fingersLeft, at) => {
      if (fingersLeft > 0) {
        clean = false;
        return undefined;
      }
      const stamped = stampOk(start.at) && stampOk(at);
      const held = stamped ? at - start.at : clock() - start.read;
      const tap = clean && still(x, y) && held < TAP_MAX_MS;
      clean = false;
      return tap;
    },
    cancel: () => {
      clean = false;
    },
  };
};
