import { QvpOrnaments } from "@quran.ws/qvp-react-native";
import { useEffect, useState, useSyncExternalStore } from "react";

import { EngineData } from "@/services/quran-engine/engineData";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran-engine");

// Empty until the file is on the phone; it may land while the reader is open.
const useOrnamentsUri = () => useSyncExternalStore(EngineData.subscribe, EngineData.ornamentsUri);

export const useOrnamentsInstalled = (): boolean => useOrnamentsUri() !== "";

// The installed ornament set, freed when the reader leaves.
export const useEngineOrnaments = (installed: boolean) => {
  const [set, setSet] = useState<QvpOrnaments | null>(null);
  const uri = useOrnamentsUri();
  useEffect(() => {
    if (!installed || !uri) return;
    let live = true;
    let loaded: QvpOrnaments | null = null;
    QvpOrnaments.load(uri)
      .then((next) => {
        loaded = next;
        if (live) setSet(next);
        else void next.free();
      })
      .catch((error: unknown) => {
        // Pages still draw; only the painted ornaments are missing.
        log.e("Ornaments", "Engine ornaments failed", error instanceof Error ? error : undefined);
        if (live) setSet(null);
      });
    return () => {
      live = false;
      // A freed set must not reach a page while the next one loads.
      setSet(null);
      void loaded?.free();
    };
  }, [installed, uri]);
  return set;
};
