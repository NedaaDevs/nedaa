import type { StateStorage } from "zustand/middleware";

import { LOG_EVENT } from "@/constants/LogEvents";
import type { PersistStore } from "@/constants/logEvents/persist";
import { safeLogEvent } from "@/utils/safeLogEvent";

export const withPersistWriteLog = <R>(
  store: PersistStore,
  storage: StateStorage<R>
): StateStorage<R> => {
  const fail = (error: unknown): never => {
    // A persistence error can contain serialized state.
    safeLogEvent(LOG_EVENT.PERSIST_WRITE_FAILED, { store, count: 1 });
    throw error;
  };

  return {
    getItem: (key) => storage.getItem(key),
    removeItem: (key) => storage.removeItem(key),
    setItem: (key, value) => {
      try {
        const result = storage.setItem(key, value);
        if (result instanceof Promise) return result.catch(fail) as R;
        return result;
      } catch (error) {
        return fail(error);
      }
    },
  };
};
