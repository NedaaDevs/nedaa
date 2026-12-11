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

/** Hears every report; returns the way to stop hearing. */
export const onPersistUnreadable = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
