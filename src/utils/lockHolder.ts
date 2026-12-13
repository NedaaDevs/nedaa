import {
  LOCK_HOLD_ACTION_NAME,
  LOCK_HOLD_MAX_SECONDS,
  LOCK_HOLD_STATUS,
  type LockHoldAction,
} from "@/constants/DevLockHold";

export type LockHoldState =
  | { status: typeof LOCK_HOLD_STATUS.IDLE }
  | { status: typeof LOCK_HOLD_STATUS.HOLDING; action: LockHoldAction; since: number }
  | {
      status: typeof LOCK_HOLD_STATUS.RELEASED;
      action: LockHoldAction;
      since: number;
      at: number;
      error: string | null;
      /** The rollback failed, so the lock stays held until the app relaunches. */
      stuck: boolean;
      /** The hold ended before its time so the app could be suspended. */
      cutShort: boolean;
    };

/** How a hold ended: `cutShort` when it rolled back early for suspension. */
export type LockHoldEnd = { cutShort: boolean };

/** A runner's failure that leaves its lock held: the rollback did not run. */
export class LockHoldStuckError extends Error {
  /** How the hold ended before its rollback failed. */
  readonly end: LockHoldEnd;

  constructor(cause: unknown, end: LockHoldEnd = { cutShort: false }) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    super(`rollback failed: ${reason}`, { cause });
    this.name = "LockHoldStuckError";
    this.end = end;
  }
}

/** Holds the lock for `seconds` and settles once it is released. */
export type LockHoldRunner = (seconds: number) => Promise<LockHoldEnd>;

export type LockHolder = {
  getState: () => LockHoldState;
  subscribe: (listener: () => void) => () => void;
  /** False at once while a hold runs or the action is stuck; else true. */
  hold: (action: LockHoldAction, seconds: number) => Promise<boolean>;
  /** True once the action's rollback failed; it stays so until relaunch. */
  isStuck: (action: LockHoldAction) => boolean;
};

const IDLE: LockHoldState = { status: LOCK_HOLD_STATUS.IDLE };

export const createLockHolder = (
  runners: Readonly<Record<LockHoldAction, LockHoldRunner>>,
  now: () => number = Date.now
): LockHolder => {
  let state: LockHoldState = IDLE;
  const stuck = new Set<LockHoldAction>();
  const listeners = new Set<() => void>();
  const set = (next: LockHoldState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  const hold = async (action: LockHoldAction, seconds: number): Promise<boolean> => {
    if (state.status === LOCK_HOLD_STATUS.HOLDING || stuck.has(action)) return false;
    const since = now();
    set({ status: LOCK_HOLD_STATUS.HOLDING, action, since });
    let error: string | null = null;
    let cutShort = false;
    try {
      ({ cutShort } = await runners[action](seconds));
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
      if (caught instanceof LockHoldStuckError) {
        stuck.add(action);
        ({ cutShort } = caught.end);
      }
    }
    const isStuck = stuck.has(action);
    set({
      status: LOCK_HOLD_STATUS.RELEASED,
      action,
      since,
      at: now(),
      error,
      stuck: isStuck,
      cutShort,
    });
    return true;
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    hold,
    isStuck: (action) => stuck.has(action),
  };
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Local HH:MM:SS, to match a system log timestamp. */
const clockOf = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const WRITES_LOST = "writes since then are lost";

/** Standing line for a stuck action, shown whatever the latest hold was. */
export const describeStuckAction = (action: LockHoldAction): string =>
  `${LOCK_HOLD_ACTION_NAME[action]} still locked: relaunch the app; ${WRITES_LOST}`;

export const describeLockHoldState = (state: LockHoldState): string => {
  switch (state.status) {
    case LOCK_HOLD_STATUS.IDLE:
      return "idle";
    case LOCK_HOLD_STATUS.HOLDING:
      return `holding ${LOCK_HOLD_ACTION_NAME[state.action]} since ${clockOf(state.since)}`;
    case LOCK_HOLD_STATUS.RELEASED: {
      if (state.stuck) {
        const name = LOCK_HOLD_ACTION_NAME[state.action];
        return (
          `${name} still locked: rollback failed at ${clockOf(state.at)}, ` +
          `relaunch the app; ${WRITES_LOST}`
        );
      }
      const name = LOCK_HOLD_ACTION_NAME[state.action];
      const released = state.cutShort
        ? `${name} released early at ${clockOf(state.at)}, before suspension`
        : `${name} released at ${clockOf(state.at)}`;
      return state.error === null ? released : `${released} (failed: ${state.error})`;
    }
    default: {
      const unhandled: never = state;
      throw new Error(`unhandled lock hold state: ${JSON.stringify(unhandled)}`);
    }
  }
};

/** The seconds every hold runner takes: finite, above zero, up to the cap. */
export const isHoldSeconds = (seconds: number): boolean =>
  Number.isFinite(seconds) && seconds > 0 && seconds <= LOCK_HOLD_MAX_SECONDS;

const WHOLE_SECONDS = /^\d+$/;

/** Whole seconds from one to the cap; null for anything else. */
export const parseHoldSeconds = (text: string): number | null => {
  const trimmed = text.trim();
  if (!WHOLE_SECONDS.test(trimmed)) return null;
  const seconds = Number(trimmed);
  return seconds >= 1 && seconds <= LOCK_HOLD_MAX_SECONDS ? seconds : null;
};
