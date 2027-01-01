import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { EngineMushaf } from "@/enums/quranReader";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useIsOffline } from "@/hooks/useIsOffline";
import { useSpendsMobileData } from "@/hooks/useSpendsMobileData";
import { EngineData } from "@/services/quran-engine/engineData";
import {
  ornamentsStartByThemselves,
  pausesOffline,
  resumesWhenOnline,
  startsByItself,
  yieldsToMobileData,
} from "@/services/quran-engine/engineDataPlan";
import { getEngineSource } from "@/services/quran-engine/engineManifest";
import type { QuranEngineData, QuranEnginePages } from "@/types/quran";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("EngineData");

type MushafSizes = Record<EngineMushaf, number | null>;
const NO_SIZES: MushafSizes = {
  [EngineMushaf.MADINAH_1441]: null,
  [EngineMushaf.MADINAH_1405]: null,
};

// Each print's download; the ornaments come with the first one alone.
const downloadSizes = (data: QuranEngineData | null, hasOrnaments: boolean): MushafSizes => {
  if (!data) return NO_SIZES;
  const ornaments = hasOrnaments ? 0 : (data.ornaments?.bytes ?? 0);
  const sizeOf = (pages: QuranEnginePages | null | undefined) =>
    pages ? pages.bytes + ornaments : null;
  return {
    [EngineMushaf.MADINAH_1441]: sizeOf(data.pages),
    [EngineMushaf.MADINAH_1405]: sizeOf(data.pages1405),
  };
};

// The longest the reader waits on the install check before it picks its pages.
export const ENGINE_CHECK_WAIT_MS = 3000;

// Whether the pages the reader draws are on the phone, and the size of their
// download. It only reads: a screen that asks about it does not start one.
export const useEngineInstall = () => {
  const state = useSyncExternalStore(EngineData.subscribe, EngineData.snapshot);
  const [answered, setAnswered] = useState(false);
  // The check answered, failed or outran its wait; only an answer starts work.
  const [settled, setSettled] = useState(false);
  const [published, setPublished] = useState<QuranEngineData | null>(null);
  const hasOrnaments = useSyncExternalStore(EngineData.subscribe, EngineData.ornamentsUri) !== "";
  const offline = useIsOffline();

  useEffect(() => {
    let live = true;
    const settle = () => live && setSettled(true);
    const wait = setTimeout(settle, ENGINE_CHECK_WAIT_MS);
    void EngineData.status()
      .then(() => live && setAnswered(true))
      .catch((error: unknown) => log.w("Check", `Install check failed: ${String(error)}`))
      .finally(settle);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, []);

  // A lookup that found nothing is made again when the connection changes.
  const known = published !== null;
  useEffect(() => {
    if (known) return;
    let live = true;
    void getEngineSource().then((source) => {
      if (live && source) setPublished(source.data);
    });
    return () => {
      live = false;
    };
  }, [known, offline]);

  const sizes = downloadSizes(published, hasOrnaments);
  return { state, answered, settled, sizes, sizeBytes: sizes[state.mushaf] };
};

// The engine page data and its updates: by itself on Wi-Fi, by tap on mobile
// data. Leaving the front saves its place, so a kill there resumes.
export const useEngineData = () => {
  const { state, answered, settled, sizeBytes } = useEngineInstall();
  const spendsMobileData = useSpendsMobileData();
  const offline = useIsOffline();
  const { isActive: foreground } = useAppVisibility();

  useEffect(() => {
    if (!foreground) EngineData.suspend();
  }, [foreground]);

  // The chosen print is the one that downloads; the pages may still be of the
  // other one until it is whole.
  const { status, held, byReader, update } = useSyncExternalStore(
    EngineData.subscribe,
    EngineData.chosenSnapshot
  );
  useEffect(() => {
    if (!answered) return;
    if (
      yieldsToMobileData({ status, spendsMobileData, byReader, update }) ||
      pausesOffline({ offline, update })
    ) {
      EngineData.suspend();
    } else if (
      startsByItself({ status, spendsMobileData, offline, foreground, held, byReader, update })
    ) {
      void EngineData.start();
    }
  }, [answered, status, spendsMobileData, offline, foreground, held, byReader, update]);

  useEffect(() => {
    if (answered && ornamentsStartByThemselves({ status, offline, foreground, held })) {
      void EngineData.fetchOrnaments();
    }
  }, [answered, status, offline, foreground, held]);

  const download = useCallback(() => void EngineData.start({ byReader: true }), []);
  const pause = useCallback(() => EngineData.pause(), []);
  const remove = useCallback(() => void EngineData.remove(), []);

  const resumesOnline = resumesWhenOnline({ status, held });

  return {
    state,
    settled,
    sizeBytes,
    savedBytes: state.bytes ?? null,
    spendsMobileData,
    offline,
    resumesOnline,
    download,
    pause,
    remove,
  };
};
