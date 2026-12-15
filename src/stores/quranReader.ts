import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { QURAN_READER_STORE_KEY } from "@/constants/DB";
import {
  RecitationFollowLevel,
  type EnginePageSize,
  type PageTone,
  type ReaderView,
} from "@/enums/quranReader";
import { AppLogger } from "@/utils/appLogger";
import type { AyahRef } from "@/utils/mushafAddress";
import { reportFailedRead } from "@/utils/persistRead";

const log = AppLogger.create("quran-reader");

type QuranReaderState = {
  // The engine reader, in developer builds.
  engineEnabled: boolean;
  setEngineEnabled: (on: boolean) => void;
  // The page size the reader picked on a large screen; null until they pick.
  pageSize: EnginePageSize | null;
  setPageSize: (size: EnginePageSize) => void;
  // The light page colour the reader picked; null derives it from 2.x values.
  pageTone: PageTone | null;
  setPageTone: (tone: PageTone) => void;
  // The view the reader chose; null until the first open's chooser.
  view: ReaderView | null;
  setView: (view: ReaderView) => void;
  // Tajweed colours on the page; null follows the edition read in 2.x.
  tajweedColours: boolean | null;
  setTajweedColours: (on: boolean) => void;
  followLevel: RecitationFollowLevel;
  setFollowLevel: (level: RecitationFollowLevel) => void;
  // The ayah the reader last stayed on; null until the stored page is read.
  lastRead: AyahRef | null;
  saveLastRead: (place: AyahRef) => void;
  // Keeps the place read from the 2.x page, unless one is saved already.
  adoptMappedPlace: (place: AyahRef) => void;
  // The note on the 1405 pages has been shown.
  note1405Seen: boolean;
  see1405Note: () => void;
};

type Persisted = Pick<
  QuranReaderState,
  | "engineEnabled"
  | "pageSize"
  | "pageTone"
  | "view"
  | "tajweedColours"
  | "followLevel"
  | "lastRead"
  | "note1405Seen"
>;

// Settings of the engine reader, apart from quran-storage so a 2.x install's
// stored reader state is never rewritten.
export const useQuranReaderStore = create<QuranReaderState>()(
  persist(
    (set) => ({
      engineEnabled: false,
      setEngineEnabled: (on) => set({ engineEnabled: on }),
      pageSize: null,
      setPageSize: (size) => set({ pageSize: size }),
      pageTone: null,
      setPageTone: (tone) => set({ pageTone: tone }),
      view: null,
      setView: (view) => set({ view }),
      tajweedColours: null,
      setTajweedColours: (on) => set({ tajweedColours: on }),
      followLevel: RecitationFollowLevel.VERSE,
      setFollowLevel: (followLevel) => set({ followLevel }),
      lastRead: null,
      saveLastRead: (place) => set({ lastRead: place }),
      adoptMappedPlace: (place) => set((prev) => (prev.lastRead ? {} : { lastRead: place })),
      note1405Seen: false,
      see1405Note: () => set({ note1405Seen: true }),
    }),
    {
      name: QURAN_READER_STORE_KEY,
      version: 2,
      migrate: (persisted, version): Partial<Persisted> => {
        if (version !== 1 || !persisted || typeof persisted !== "object") return {};
        const legacy =
          "followPages" in persisted ? persisted : { ...persisted, followPages: undefined };
        const { followPages, ...settings } = legacy;
        return {
          ...settings,
          followLevel:
            followPages === false ? RecitationFollowLevel.OFF : RecitationFollowLevel.VERSE,
        };
      },
      storage: createJSONStorage(() => Storage),
      partialize: (state): Persisted => ({
        engineEnabled: state.engineEnabled,
        pageSize: state.pageSize,
        pageTone: state.pageTone,
        view: state.view,
        tajweedColours: state.tajweedColours,
        followLevel: state.followLevel,
        lastRead: state.lastRead,
        note1405Seen: state.note1405Seen,
      }),
      // A failed read leaves the defaults; the reader opens on them.
      onRehydrateStorage: reportFailedRead((): object => useQuranReaderStore.persist, {
        onUnreadable: (error) => log.w("Store", `Saved reader settings not read: ${String(error)}`),
      }),
    }
  )
);
