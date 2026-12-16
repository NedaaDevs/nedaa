import { useEffect } from "react";

import { DownloadStatus } from "@/enums/quran";
import { useEngineData } from "@/hooks/useEngineData";
import { EngineData } from "@/services/quran-engine/engineData";
import { useEngineOn } from "@/services/quran-engine/engineSupport";
import { useQuranReaderStore } from "@/stores/quranReader";

/** Mounted only while pages are owed: the engine's own rule downloads them. */
const PagesDue = () => {
  const { status } = useEngineData().state;
  const setEnginePagesDue = useQuranReaderStore((state) => state.setEnginePagesDue);

  useEffect(() => {
    if (status === DownloadStatus.COMPLETE) setEnginePagesDue(false);
  }, [status, setEnginePagesDue]);

  useEffect(
    () => () => {
      // The Classic reader has no use for the pages still on their way.
      if (!useQuranReaderStore.getState().engineEnabled) EngineData.suspend();
    },
    []
  );
  return null;
};

/** Downloads the new reader's pages chosen in onboarding, on any screen. */
export const EnginePagesDownload = () => {
  const engineOn = useEngineOn();
  const due = useQuranReaderStore((state) => state.enginePagesDue);
  return engineOn && due ? <PagesDue /> : null;
};
