import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { EnginePageSize } from "@/enums/quranReader";

type QuranReaderState = {
  // The engine reader, in developer builds.
  engineEnabled: boolean;
  setEngineEnabled: (on: boolean) => void;
  // The page size the reader picked on a large screen; null until they pick.
  pageSize: EnginePageSize | null;
  setPageSize: (size: EnginePageSize) => void;
};

// Settings of the engine reader, apart from quran-storage so a 2.x install's
// stored reader state is never rewritten.
export const useQuranReaderStore = create<QuranReaderState>()(
  persist(
    (set) => ({
      engineEnabled: false,
      setEngineEnabled: (on) => set({ engineEnabled: on }),
      pageSize: null,
      setPageSize: (size) => set({ pageSize: size }),
    }),
    {
      name: "quran-reader",
      version: 1,
      storage: createJSONStorage(() => Storage),
      partialize: ({ engineEnabled, pageSize }) => ({ engineEnabled, pageSize }),
    }
  )
);

// False until the stored settings are read; the defaults stand in till then.
export const useQuranReaderHydrated = (): boolean =>
  useSyncExternalStore(
    useQuranReaderStore.persist.onFinishHydration,
    useQuranReaderStore.persist.hasHydrated
  );
