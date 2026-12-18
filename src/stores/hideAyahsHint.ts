import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { HIDE_AYAHS_HINT_STORE_KEY } from "@/constants/DB";
import { withPersistReadLog, reportFailedRead } from "@/utils/persistRead";

type HideAyahsHintStore = {
  // Set once the reader has seen how a tap shows the next word.
  hintSeen: boolean;
  markHintSeen: () => void;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const useHideAyahsHintStore = create<HideAyahsHintStore>()(
  persist(
    (set) => ({
      hintSeen: false,
      markHintSeen: () => set({ hintSeen: true }),
    }),
    withPersistReadLog({
      name: HIDE_AYAHS_HINT_STORE_KEY,
      storage: createJSONStorage(() => Storage),
      partialize: (state) => ({ hintSeen: state.hintSeen }),
      onRehydrateStorage: reportFailedRead((): object => useHideAyahsHintStore.persist),
      // Seen is a saved true, or a mark made before the read resolved.
      merge: (persisted, current) => ({
        ...current,
        hintSeen: current.hintSeen || (isRecord(persisted) && persisted.hintSeen === true),
      }),
    })
  )
);
