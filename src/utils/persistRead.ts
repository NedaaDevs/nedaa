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
 * waits, as a sync storage reads inside create(), before `persist` can name the
 * store. A promise, not queueMicrotask: fake timers hold that one. No logger
 * here, so a store that does not log loads no file logger.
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
