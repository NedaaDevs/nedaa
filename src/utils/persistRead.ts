import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("persist");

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

/**
 * onRehydrateStorage for a store a screen waits on: a failed read is marked,
 * then logged; a good read goes to `onRead`. The mark waits a microtask, as a
 * sync storage reads inside create(), before `persist` can name the store.
 */
export const reportFailedRead =
  <S>(name: string, persist: () => object, onRead?: (state: S | undefined) => void) =>
  () =>
  (state?: S, error?: unknown): void => {
    if (!error) {
      onRead?.(state);
      return;
    }
    queueMicrotask(() => reportPersistUnreadable(persist()));
    log.w("Store", `Saved record ${name} not read: ${String(error)}`);
  };

/** Hears every report; returns the way to stop hearing. */
export const onPersistUnreadable = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
