import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { QURAN_READER_STORE_KEY } from "@/constants/DB";
import type { EnginePageSize } from "@/enums/quranReader";
import { AppLogger } from "@/utils/appLogger";
import { reportPersistUnreadable } from "@/utils/persistRead";

const log = AppLogger.create("quran-reader");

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
      name: QURAN_READER_STORE_KEY,
      version: 1,
      storage: createJSONStorage(() => Storage),
      partialize: ({ engineEnabled, pageSize }) => ({ engineEnabled, pageSize }),
      // A failed read leaves the defaults; the reader opens on them. The read
      // is async, so this runs after create() returns and can name the store.
      // The report comes first, so a failing log cannot skip it.
      onRehydrateStorage: () => (_state, error) => {
        if (!error) return;
        reportPersistUnreadable(useQuranReaderStore.persist);
        log.w("Store", `Stored reader settings not read: ${String(error)}`);
      },
    }
  )
);
