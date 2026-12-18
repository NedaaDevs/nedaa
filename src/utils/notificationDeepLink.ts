import { AppLogger } from "@/utils/appLogger";
import { QuranContentDB } from "@/services/quran-content-db";
import { useQuranStore } from "@/stores/quran";
import { openAtAyah } from "@/services/quran-engine/ayahJump";

const log = AppLogger.create("notifications");

// Resolves a Quran reminder tap to the surah's first page and drives the reader.
// The page is resolved from the content DB at runtime (edition-safe); a missing
// surah or undownloaded content is a graceful no-op (the reader stays put).
export const openQuranReminderTarget = async (data: { surah?: number }): Promise<void> => {
  if (!data.surah) return;
  try {
    const surah = await QuranContentDB.getSurah(data.surah);
    if (!surah) return;
    openAtAyah(useQuranStore.getState().setCurrentPage, {
      surah: surah.number,
      ayah: 1,
      page: surah.pageStart,
    });
  } catch (error) {
    log.e("QuranReminder", "Deep-link failed", error);
  }
};
