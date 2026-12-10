import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type QuranReaderState = {
  // The engine reader, in developer builds.
  engineEnabled: boolean;
  setEngineEnabled: (on: boolean) => void;
};

// Settings of the engine reader, apart from quran-storage so a 2.x install's
// stored reader state is never rewritten.
export const useQuranReaderStore = create<QuranReaderState>()(
  persist(
    (set) => ({
      engineEnabled: false,
      setEngineEnabled: (on) => set({ engineEnabled: on }),
    }),
    {
      name: "quran-reader",
      version: 1,
      storage: createJSONStorage(() => Storage),
      partialize: ({ engineEnabled }) => ({ engineEnabled }),
    }
  )
);
