import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { QURAN_READER_STORE_KEY } from "@/constants/DB";
import { AUTO_SCROLL_SPEED_LEVELS } from "@/constants/Quran";
import { AutoScrollSpeed } from "@/enums/quran";
import {
  EngineMushaf,
  RecitationFollowLevel,
  RecitedWordLook,
  type EnginePageSize,
  type PageTone,
  type ReaderView,
} from "@/enums/quranReader";
import { savedTextStep } from "@/utils/largeSlots";
import type { AyahRef } from "@/utils/mushafAddress";
import { withPersistReadLog, reportFailedRead } from "@/utils/persistRead";

export const deriveAutoScrollPace = (speed: number): AutoScrollSpeed => {
  if (speed <= AUTO_SCROLL_SPEED_LEVELS[2]) return AutoScrollSpeed.SLOW;
  if (speed <= AUTO_SCROLL_SPEED_LEVELS[4]) return AutoScrollSpeed.MEDIUM;
  return AutoScrollSpeed.FAST;
};

type QuranReaderState = {
  // The engine reader; off means the Classic reader.
  engineEnabled: boolean;
  setEngineEnabled: (on: boolean) => void;
  // The new reader was chosen in onboarding and its pages are not in yet;
  // turning to the Classic reader lets go of them.
  enginePagesDue: boolean;
  setEnginePagesDue: (due: boolean) => void;
  // The print the reader chose; its pages show once they are on the phone.
  mushaf: EngineMushaf;
  setMushaf: (mushaf: EngineMushaf) => void;
  // The page size the reader picked on a large screen; null until they pick.
  pageSize: EnginePageSize | null;
  setPageSize: (size: EnginePageSize) => void;
  // Two facing pages wherever two fit at full size; off keeps one page.
  twoPages: boolean;
  setTwoPages: (on: boolean) => void;
  // The status bar leaves with the reader's bars; off keeps it showing.
  hideStatusBar: boolean;
  setHideStatusBar: (on: boolean) => void;
  // The light page colour the reader picked; null derives it from 2.x values.
  pageTone: PageTone | null;
  setPageTone: (tone: PageTone) => void;
  // The view the reader chose; null until the first open's chooser.
  view: ReaderView | null;
  setView: (view: ReaderView) => void;
  // Tajweed colours on the page; null follows the edition read in 2.x.
  tajweedColours: boolean | null;
  setTajweedColours: (on: boolean) => void;
  // The engine's text step a pinch sets; 0 is the printed page.
  pageTextStep: number;
  setPageTextStep: (step: number) => void;
  autoScrollPace: AutoScrollSpeed | null;
  setAutoScrollPace: (pace: AutoScrollSpeed) => void;
  followLevel: RecitationFollowLevel;
  setFollowLevel: (level: RecitationFollowLevel) => void;
  recitedWordLook: RecitedWordLook;
  setRecitedWordLook: (look: RecitedWordLook) => void;
  // The ayah the reader last stayed on; null until the stored page is read.
  lastRead: AyahRef | null;
  saveLastRead: (place: AyahRef) => void;
  // Keeps the place read from the 2.x page, unless one is saved already.
  adoptMappedPlace: (place: AyahRef) => void;
  // The note on the 1405 pages has been shown.
  note1405Seen: boolean;
  see1405Note: () => void;
  // The line about counting plays and downloads has been shown; with the
  // four-step onboarding, nothing is counted before it.
  usageNoteSeen: boolean;
  seeUsageNote: () => void;
};

type Persisted = Pick<
  QuranReaderState,
  | "engineEnabled"
  | "enginePagesDue"
  | "mushaf"
  | "pageSize"
  | "twoPages"
  | "hideStatusBar"
  | "pageTone"
  | "view"
  | "tajweedColours"
  | "pageTextStep"
  | "autoScrollPace"
  | "followLevel"
  | "recitedWordLook"
  | "lastRead"
  | "note1405Seen"
  | "usageNoteSeen"
>;

// Versions 1 to 3 as they were read before the page size was cleared:
// version 3 keeps every setting, versions 1 and 2 turn the engine on once.
const migrateToVersion3 = (persisted: object, version: number): Partial<Persisted> => {
  const saved = persisted as Partial<Persisted>;
  if (version === 3) return saved;
  // A follow switch (version 1, or the version 2 that turned the engine
  // on already) reads as a follow level; that 2 keeps the engine choice.
  if ("followPages" in persisted) {
    const { followPages, ...settings } = persisted as Partial<Persisted> & {
      followPages?: boolean;
    };
    return {
      ...settings,
      followLevel: followPages === false ? RecitationFollowLevel.OFF : RecitationFollowLevel.VERSE,
      ...(version === 1 ? { engineEnabled: true } : {}),
    };
  }
  return { ...saved, engineEnabled: true };
};

// Settings of the engine reader, apart from quran-storage so a 2.x install's
// stored reader state is never rewritten.
export const useQuranReaderStore = create<QuranReaderState>()(
  persist(
    (set) => ({
      engineEnabled: true,
      setEngineEnabled: (on) =>
        set(on ? { engineEnabled: true } : { engineEnabled: false, enginePagesDue: false }),
      enginePagesDue: false,
      setEnginePagesDue: (due) => set({ enginePagesDue: due }),
      mushaf: EngineMushaf.MADINAH_1441,
      setMushaf: (mushaf) => set({ mushaf }),
      pageSize: null,
      setPageSize: (size) => set({ pageSize: size }),
      twoPages: true,
      setTwoPages: (on) => set({ twoPages: on }),
      hideStatusBar: true,
      setHideStatusBar: (on) => set({ hideStatusBar: on }),
      pageTone: null,
      setPageTone: (tone) => set({ pageTone: tone }),
      view: null,
      setView: (view) => set({ view }),
      tajweedColours: null,
      setTajweedColours: (on) => set({ tajweedColours: on }),
      pageTextStep: 0,
      setPageTextStep: (pageTextStep) => set({ pageTextStep }),
      autoScrollPace: null,
      setAutoScrollPace: (pace) => set({ autoScrollPace: pace }),
      followLevel: RecitationFollowLevel.VERSE,
      setFollowLevel: (followLevel) => set({ followLevel }),
      recitedWordLook: RecitedWordLook.BAND,
      setRecitedWordLook: (recitedWordLook) => set({ recitedWordLook }),
      lastRead: null,
      saveLastRead: (place) => set({ lastRead: place }),
      adoptMappedPlace: (place) => set((prev) => (prev.lastRead ? {} : { lastRead: place })),
      note1405Seen: false,
      see1405Note: () => set({ note1405Seen: true }),
      usageNoteSeen: false,
      seeUsageNote: () => set({ usageNoteSeen: true }),
    }),
    withPersistReadLog({
      name: QURAN_READER_STORE_KEY,
      version: 4,
      storage: createJSONStorage(() => Storage),
      partialize: (state): Persisted => ({
        engineEnabled: state.engineEnabled,
        enginePagesDue: state.enginePagesDue,
        mushaf: state.mushaf,
        pageSize: state.pageSize,
        twoPages: state.twoPages,
        hideStatusBar: state.hideStatusBar,
        pageTone: state.pageTone,
        view: state.view,
        tajweedColours: state.tajweedColours,
        pageTextStep: state.pageTextStep,
        autoScrollPace: state.autoScrollPace,
        followLevel: state.followLevel,
        recitedWordLook: state.recitedWordLook,
        lastRead: state.lastRead,
        note1405Seen: state.note1405Seen,
        usageNoteSeen: state.usageNoteSeen,
      }),
      // Version 3 turns the engine reader on once: before it, only developer
      // builds offered the choice. Version 4 clears the stored page size once,
      // so the first-open choice shows again with the screen's preset picked.
      // The reader's choices hold from then on.
      migrate: (persisted, version): Partial<Persisted> => {
        if (!persisted || typeof persisted !== "object") return {};
        if (version === 4) return persisted as Partial<Persisted>;
        if (version !== 1 && version !== 2 && version !== 3) return {};
        return { ...migrateToVersion3(persisted, version), pageSize: null };
      },
      // A saved pace this build does not offer reads as none picked, a word
      // look it does not offer as the band, a print it does not have as 1441.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<Persisted>;
        const offered = Object.values(AutoScrollSpeed).some((p) => p === saved.autoScrollPace);
        const look = Object.values(RecitedWordLook).find((l) => l === saved.recitedWordLook);
        const mushaf = Object.values(EngineMushaf).find((m) => m === saved.mushaf);
        return {
          ...current,
          ...saved,
          mushaf: mushaf ?? EngineMushaf.MADINAH_1441,
          autoScrollPace: offered ? saved.autoScrollPace! : null,
          recitedWordLook: look ?? RecitedWordLook.BAND,
          pageTextStep: savedTextStep(saved.pageTextStep),
        };
      },
      // A failed read leaves the defaults; the reader opens on them.
      onRehydrateStorage: reportFailedRead((): object => useQuranReaderStore.persist),
    })
  )
);
