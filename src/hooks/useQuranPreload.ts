import { useEffect } from "react";
import { router } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { QURAN_PRELOAD_AFTER_MS } from "@/constants/QuranReveal";
import { DownloadStatus } from "@/enums/quran";
import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import { QuranContentDB } from "@/services/quran-content-db";
import { EngineData } from "@/services/quran-engine/engineData";
import { EngineUpdate } from "@/services/quran-engine/engineDataPlan";
import { useEngineOn } from "@/services/quran-engine/engineSupport";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("QuranPreload");

/**
 * Mounts the reader behind Home once the app is at rest, so its tab opens on a
 * drawn page. Only a reader that has its pages and text and nothing left to ask
 * mounts early: a first open asks for a view, shows the walkthrough and starts
 * the download. A missing ornament file or a newer text may still be fetched.
 */
export const useQuranPreload = () => {
  const readerRead = usePersistHydrated(useQuranReaderStore.persist);
  const quranRead = usePersistHydrated(useQuranStore.persist);
  const engine = useEngineOn();
  const viewKept = useQuranReaderStore((s) => s.view !== null);
  const guideSeen = useQuranStore((s) => s.hasSeenQuranGuide);
  const settled = readerRead && quranRead && engine && viewKept && guideSeen;

  useEffect(() => {
    if (!settled) return;
    let live = true;
    const preload = async () => {
      const { status, update } = await EngineData.status();
      if (!live || status !== DownloadStatus.COMPLETE || update !== EngineUpdate.NONE) return;
      // The reader opens the Quran text and would fetch it if it were missing.
      await QuranContentDB.warmInstalledContentDb();
      if (!live || !QuranContentDB.isContentDbReady()) return;
      router.prefetch(BACK_DESTINATION.QURAN.href);
    };
    const timer = setTimeout(() => {
      preload().catch((error: unknown) => log.w("Preload", String(error)));
    }, QURAN_PRELOAD_AFTER_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [settled]);
};
