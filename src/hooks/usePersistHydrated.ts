import { useSyncExternalStore } from "react";

import { isPersistUnreadable, onPersistUnreadable } from "@/utils/persistRead";

/** The load-state half of a persisted zustand store. */
type PersistLoad = {
  hasHydrated: () => boolean;
  onFinishHydration: (listener: () => void) => () => void;
};

/**
 * True once a persisted store has read its saved record, or has reported that
 * it could not; its defaults show until then.
 */
export const usePersistHydrated = (persist: PersistLoad): boolean =>
  useSyncExternalStore(
    (onChange) => {
      const stopFinish = persist.onFinishHydration(onChange);
      const stopUnreadable = onPersistUnreadable(onChange);
      return () => {
        stopFinish();
        stopUnreadable();
      };
    },
    () => persist.hasHydrated() || isPersistUnreadable(persist)
  );
