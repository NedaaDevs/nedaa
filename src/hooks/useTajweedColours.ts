import { useEffect, useSyncExternalStore } from "react";

import { MushafVersion } from "@/enums/quran";
import { EngineData } from "@/services/quran-engine/engineData";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";

// Both stores read from disk, so the edition and any saved choice are known.
const subscribeHydration = (listener: () => void) => {
  const offReader = useQuranReaderStore.persist.onFinishHydration(listener);
  const offQuran = useQuranStore.persist.onFinishHydration(listener);
  return () => {
    offReader();
    offQuran();
  };
};
const storesHydrated = () =>
  useQuranReaderStore.persist.hasHydrated() && useQuranStore.persist.hasHydrated();

// Tajweed colours start on for a reader of the tajweed edition, off otherwise.
// The start is saved the first time the engine reader opens, so a later
// edition change leaves it. Pages without a tajweed set draw one ink.
export const useTajweedColours = () => {
  const available = useSyncExternalStore(EngineData.subscribe, EngineData.hasTajweed);
  const hydrated = useSyncExternalStore(subscribeHydration, storesHydrated);
  const picked = useQuranReaderStore((s) => s.tajweedColours);
  const version = useQuranStore((s) => s.currentVersion);
  const setOn = useQuranReaderStore((s) => s.setTajweedColours);
  const start = version === MushafVersion.V4;

  useEffect(() => {
    if (hydrated && picked === null) setOn(start);
  }, [hydrated, picked, start, setOn]);

  return { on: available && (picked ?? start), available, setOn };
};
