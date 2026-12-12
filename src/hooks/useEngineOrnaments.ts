import { QvpOrnaments } from "@quran.ws/qvp-react-native";
import { useEffect, useState } from "react";

import { EngineData } from "@/services/quran-engine/engineData";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran-engine");

// The installed ornament set, freed when the reader leaves.
export const useEngineOrnaments = (installed: boolean) => {
  const [set, setSet] = useState<QvpOrnaments | null>(null);
  useEffect(() => {
    if (!installed) return;
    let live = true;
    let loaded: QvpOrnaments | null = null;
    QvpOrnaments.load(EngineData.ornamentsUri())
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
  }, [installed]);
  return set;
};
