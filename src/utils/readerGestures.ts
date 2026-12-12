// A tap toggles the floating bars only when short, still and clear of a page
// settling; the bars hide by themselves unless something holds them.

export const TAP_MAX_MOVE_PT = 10;
export const TAP_MAX_MS = 250;
export const TAP_SETTLE_MS = 300;
export const CHROME_HIDE_AFTER_MS = 4000;

export type TapFacts = { movedPt: number; durationMs: number; msSinceSettle: number };

// The hide timer runs for CHROME_HIDE_AFTER_MS; these hold the bars past it.
export type ChromeHold = {
  sheetOpen: boolean;
  sliding: boolean;
  screenReader: boolean;
};

export const isCleanTap = ({ movedPt, durationMs, msSinceSettle }: TapFacts): boolean =>
  movedPt < TAP_MAX_MOVE_PT && durationMs < TAP_MAX_MS && msSinceSettle >= TAP_SETTLE_MS;

export const shouldAutoHide = ({ sheetOpen, sliding, screenReader }: ChromeHold): boolean =>
  !sheetOpen && !sliding && !screenReader;

/** Movement a two-finger touch counts as, so it never reads as a tap. */
const MANY_FINGERS_MOVED = Number.POSITIVE_INFINITY;

/** Watches a page's touches to judge a tap reported without them. */
export type TapWatch = {
  /** A page came to rest now. */
  settle: () => void;
  down: (x: number, y: number, fingers: number) => void;
  move: (x: number, y: number, fingers: number) => void;
  /** The finger lifted: the verdict on a tap that came first, if any. */
  up: (x: number, y: number) => boolean | undefined;
  cancel: () => void;
  /** A tap arrived: its verdict once per touch, undefined while it is down. */
  tap: () => boolean | undefined;
};

export const createTapWatch = (now: () => number = Date.now): TapWatch => {
  let settledAt = Number.NEGATIVE_INFINITY;
  let start = { x: 0, y: 0, at: 0 };
  let movedPt = 0;
  let durationMs = 0;
  let pressed = false;
  let waiting = false;
  // A lifted touch not yet judged; each touch gives one verdict.
  let ended = false;

  const travel = (x: number, y: number, fingers: number) => {
    const moved = fingers > 1 ? MANY_FINGERS_MOVED : Math.hypot(x - start.x, y - start.y);
    movedPt = Math.max(movedPt, moved);
  };
  const clean = () => isCleanTap({ movedPt, durationMs, msSinceSettle: start.at - settledAt });

  return {
    settle: () => {
      settledAt = now();
    },
    down: (x, y, fingers) => {
      start = { x, y, at: now() };
      movedPt = fingers > 1 ? MANY_FINGERS_MOVED : 0;
      pressed = true;
      waiting = false;
      ended = false;
    },
    move: travel,
    up: (x, y) => {
      travel(x, y, 1);
      durationMs = now() - start.at;
      pressed = false;
      ended = !waiting;
      if (!waiting) return undefined;
      waiting = false;
      return clean();
    },
    cancel: () => {
      pressed = false;
      waiting = false;
      ended = false;
      movedPt = MANY_FINGERS_MOVED;
    },
    tap: () => {
      if (pressed) {
        waiting = true;
        return undefined;
      }
      if (!ended) return false;
      ended = false;
      return clean();
    },
  };
};
