import type { PersistOptions, StorageValue } from "zustand/middleware";

import { LOG_EVENT } from "@/constants/LogEvents";
import {
  PERSIST_FAILURE,
  type PersistFailure,
  type PersistStore,
} from "@/constants/logEvents/persist";
import { safeLogEvent } from "@/utils/safeLogEvent";

const UNKNOWN_VERSION = -1;
const INITIAL_VERSION = 0;

export const logPersistFailure = (store: PersistStore, kind: PersistFailure, version: number) => {
  // The debug store can hydrate while the file logger is loading.
  void Promise.resolve().then(() =>
    safeLogEvent(LOG_EVENT.PERSIST_HYDRATE_FAILED, {
      store,
      kind,
      version: Number.isSafeInteger(version) ? version : UNKNOWN_VERSION,
    })
  );
};

const isThenable = <T>(value: T | PromiseLike<T>): value is PromiseLike<T> =>
  typeof value === "object" &&
  value !== null &&
  "then" in value &&
  typeof value.then === "function";

/** Observes hydration without changing storage results or the store's recovery callback. */
export const withPersistReadLog = <S, P, R>(
  options: PersistOptions<S, P, R> & { name: PersistStore }
): PersistOptions<S, P, R> => {
  const { name, storage, onRehydrateStorage, migrate, version = INITIAL_VERSION } = options;
  if (!storage) return options;

  const newRead = () => ({
    version: UNKNOWN_VERSION,
    reported: false,
    kind: PERSIST_FAILURE.READ as PersistFailure,
  });
  let read = newRead();

  return {
    ...options,
    storage: {
      ...storage,
      getItem: (key) => {
        const attempt = read;
        const observe = (value: StorageValue<P> | null) => {
          if (value === null) return value;
          if (typeof value.version === "number") attempt.version = value.version;
          const malformed = typeof value !== "object" || !Object.hasOwn(value, "state");
          if (!malformed && typeof value.version === "number" && value.version !== version) {
            attempt.kind = PERSIST_FAILURE.MIGRATION;
          }
          if (
            read === attempt &&
            (malformed || (!migrate && attempt.kind === PERSIST_FAILURE.MIGRATION))
          ) {
            attempt.reported = true;
            logPersistFailure(name, attempt.kind, attempt.version);
          }
          return value;
        };
        const value = storage.getItem(key);
        return isThenable(value) ? value.then(observe) : observe(value);
      },
    },
    onRehydrateStorage(state) {
      const attempt = newRead();
      read = attempt;
      const afterRead = onRehydrateStorage?.call(this, state);
      return (hydrated, error) => {
        if (hydrated === undefined && !attempt.reported) {
          logPersistFailure(name, attempt.kind, attempt.version);
        }
        afterRead?.(hydrated, error);
      };
    },
  };
};

// A persisted store whose saved record could not be read stays on its
// defaults, and zustand never marks it as read. A store reports that here
// from its onRehydrateStorage, so its waiters stop waiting.
const unreadable = new WeakSet<object>();
const listeners = new Set<() => void>();

/** Records that a store's saved record could not be read. */
export const reportPersistUnreadable = (persist: object): void => {
  unreadable.add(persist);
  listeners.forEach((listener) => listener());
};

/** Whether a store reported its saved record as unreadable. */
export const isPersistUnreadable = (persist: object): boolean => unreadable.has(persist);

/** What a store does after its read: on the saved record, or on its defaults. */
type AfterRead<S> = {
  onRead?: (state: S | undefined) => void;
  onUnreadable?: (error: unknown) => void;
};

/**
 * onRehydrateStorage for a store a screen waits on. A failed read queues the
 * mark and then `onUnreadable`; a good read goes to `onRead`. The queued step
 * waits for create() to expose the persist API after a synchronous read.
 */
export const reportFailedRead =
  <S>(persist: () => object, { onRead, onUnreadable }: AfterRead<S> = {}) =>
  () =>
  (state?: S, error?: unknown): void => {
    if (!error) {
      onRead?.(state);
      return;
    }
    void Promise.resolve().then(() => {
      reportPersistUnreadable(persist());
      onUnreadable?.(error);
    });
  };

/** Hears every report; returns the way to stop hearing. */
export const onPersistUnreadable = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
