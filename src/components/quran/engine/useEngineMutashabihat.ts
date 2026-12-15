import { useEffect, useState, useSyncExternalStore } from "react";

import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { EngineData } from "@/services/quran-engine/engineData";
import { QuranContentDB } from "@/services/quran-content-db";
import { useQuranStore } from "@/stores/quran";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran-engine");

const NONE: ReadonlySet<string> = new Set();

// "surah:ayah" keys of the ayahs on an engine page that belong to a
// mutashabihat group. Empty while the marker setting is off.
export const useEngineMutashabihat = (page: number): ReadonlySet<string> => {
  const on = useQuranStore((s) => s.showMutashabihatMarkers);
  // The atlas comes with the installed data version.
  const dataVersion = useSyncExternalStore(
    EngineData.subscribe,
    () => EngineData.snapshot().dataVersion
  );
  const [found, setFound] = useState<{ page: number; keys: ReadonlySet<string> } | null>(null);

  useEffect(() => {
    if (!on) return;
    const ayahs = getEnginePageIndex()?.ayahsOn(page) ?? [];
    let live = true;
    QuranContentDB.getMutashabihatKeysForAyahs(ayahs)
      .then((keys) => live && setFound({ page, keys }))
      .catch((error: unknown) => {
        log.w("Mutashabihat", `Similar verses not read on page ${page}: ${String(error)}`);
        if (live) setFound({ page, keys: NONE });
      });
    return () => {
      live = false;
    };
  }, [on, page, dataVersion]);

  return on && found?.page === page ? found.keys : NONE;
};
