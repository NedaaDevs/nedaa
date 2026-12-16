import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useIsOffline } from "@/hooks/useIsOffline";
import { useSpendsMobileData } from "@/hooks/useSpendsMobileData";
import { EngineData } from "@/services/quran-engine/engineData";
import {
  pausesOffline,
  resumesWhenOnline,
  startsByItself,
  yieldsToMobileData,
} from "@/services/quran-engine/engineDataPlan";
import { getEngineSource } from "@/services/quran-engine/engineManifest";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("EngineData");

// The longest the reader waits on the install check before it picks its pages.
export const ENGINE_CHECK_WAIT_MS = 3000;

// The engine page data and its updates: by itself on Wi-Fi, by tap on mobile
// data. Leaving the front saves its place, so a kill there resumes.
export const useEngineData = () => {
  const state = useSyncExternalStore(EngineData.subscribe, EngineData.snapshot);
  const spendsMobileData = useSpendsMobileData();
  const offline = useIsOffline();
  const { isActive: foreground } = useAppVisibility();
  const [checked, setChecked] = useState(false);
  // The check answered, failed or outran its wait; only an answer starts work.
  const [settled, setSettled] = useState(false);
  const [sizeBytes, setSizeBytes] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    const settle = () => live && setSettled(true);
    const wait = setTimeout(settle, ENGINE_CHECK_WAIT_MS);
    void EngineData.status()
      .then(() => live && setChecked(true))
      .catch((error: unknown) => log.w("Check", `Install check failed: ${String(error)}`))
      .finally(settle);
    void getEngineSource().then((source) => live && setSizeBytes(source?.data.pages.bytes ?? null));
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, []);

  useEffect(() => {
    if (!foreground) EngineData.suspend();
  }, [foreground]);

  const { status, held, byReader, update } = state;
  useEffect(() => {
    if (!checked) return;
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
  }, [checked, status, spendsMobileData, offline, foreground, held, byReader, update]);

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
