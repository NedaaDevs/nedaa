import {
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
    };

/** Holds the lock for `seconds` and settles once it is released. */
export type LockHoldRunner = (seconds: number) => Promise<void>;

export type LockHolder = {
  getState: () => LockHoldState;
  subscribe: (listener: () => void) => () => void;
  /** False at once while a hold runs; true once this hold is released. */
  hold: (action: LockHoldAction, seconds: number) => Promise<boolean>;
};

const IDLE: LockHoldState = { status: LOCK_HOLD_STATUS.IDLE };

export const createLockHolder = (
  runners: Readonly<Record<LockHoldAction, LockHoldRunner>>,
  now: () => number = Date.now
): LockHolder => {
  let state: LockHoldState = IDLE;
  const listeners = new Set<() => void>();
  const set = (next: LockHoldState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  const hold = async (action: LockHoldAction, seconds: number): Promise<boolean> => {
    if (state.status === LOCK_HOLD_STATUS.HOLDING) return false;
    const since = now();
    set({ status: LOCK_HOLD_STATUS.HOLDING, action, since });
    let error: string | null = null;
    try {
      await runners[action](seconds);
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
    set({ status: LOCK_HOLD_STATUS.RELEASED, action, since, at: now(), error });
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
  };
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Local HH:MM:SS, to match a system log timestamp. */
const clockOf = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export const describeLockHoldState = (state: LockHoldState): string => {
  switch (state.status) {
    case LOCK_HOLD_STATUS.IDLE:
      return "idle";
    case LOCK_HOLD_STATUS.HOLDING:
      return `holding since ${clockOf(state.since)}`;
    case LOCK_HOLD_STATUS.RELEASED: {
      const released = `released at ${clockOf(state.at)}`;
      return state.error === null ? released : `${released} (failed: ${state.error})`;
    }
    default: {
      const unhandled: never = state;
      throw new Error(`unhandled lock hold state: ${JSON.stringify(unhandled)}`);
    }
  }
};

const WHOLE_SECONDS = /^\d+$/;

/** Whole seconds from one to the cap; null for anything else. */
export const parseHoldSeconds = (text: string): number | null => {
  const trimmed = text.trim();
  if (!WHOLE_SECONDS.test(trimmed)) return null;
  const seconds = Number(trimmed);
  return seconds >= 1 && seconds <= LOCK_HOLD_MAX_SECONDS ? seconds : null;
};
