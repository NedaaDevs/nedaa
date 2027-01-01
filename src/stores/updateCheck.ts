import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { AUTO_UPDATE_CHECK_DEFAULT } from "@/constants/UpdateCheck";
import { withPersistReadLog } from "@/utils/persistRead";
import { isVersion, readRelease, type Release } from "@/utils/updateRules";

type SavedUpdateCheck = {
  autoCheck: boolean;
  /** When a request last went out, whatever came back. */
  lastCheckedAt: number | null;
  latest: Release | null;
  dismissedVersion: string | null;
};

type UpdateCheckState = SavedUpdateCheck & {
  setAutoCheck: (autoCheck: boolean) => void;
  noteChecked: (at: number) => void;
  /** The release the server names; null once it says none is out. */
  noteLatest: (latest: Release | null) => void;
  dismiss: (version: string) => void;
};

// Read and written at once, so a dismissal is on disk when its tap ends.
const syncStorage = {
  getItem: (name: string) => Storage.getItemSync(name),
  setItem: (name: string, value: string) => Storage.setItemSync(name, value),
  removeItem: (name: string) => {
    Storage.removeItemSync(name);
  },
};

const UNTOUCHED: SavedUpdateCheck = {
  autoCheck: AUTO_UPDATE_CHECK_DEFAULT,
  lastCheckedAt: null,
  latest: null,
  dismissedVersion: null,
};

/** Each saved field on its own, so one bad field costs only itself. */
const readSaved = (saved: unknown): SavedUpdateCheck => {
  const { autoCheck, lastCheckedAt, latest, dismissedVersion }: Record<string, unknown> = {
    ...(typeof saved === "object" ? saved : null),
  };
  return {
    autoCheck: typeof autoCheck === "boolean" ? autoCheck : UNTOUCHED.autoCheck,
    lastCheckedAt: typeof lastCheckedAt === "number" ? lastCheckedAt : null,
    latest: readRelease(latest),
    dismissedVersion: isVersion(dismissedVersion) ? dismissedVersion : null,
  };
};

export const useUpdateCheckStore = create<UpdateCheckState>()(
  persist(
    (set) => ({
      ...UNTOUCHED,
      setAutoCheck: (autoCheck) => set({ autoCheck }),
      noteChecked: (lastCheckedAt) => set({ lastCheckedAt }),
      noteLatest: (latest) => set({ latest }),
      dismiss: (dismissedVersion) => set({ dismissedVersion }),
    }),
    withPersistReadLog({
      name: PERSIST_STORE.UPDATE_CHECK,
      storage: createJSONStorage(() => syncStorage),
      partialize: ({ autoCheck, lastCheckedAt, latest, dismissedVersion }) => ({
        autoCheck,
        lastCheckedAt,
        latest,
        dismissedVersion,
      }),
      merge: (persisted, current) => ({ ...current, ...readSaved(persisted) }),
    })
  )
);
