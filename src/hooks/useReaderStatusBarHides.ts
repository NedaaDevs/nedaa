import { useEngineOn } from "@/services/quran-engine/engineSupport";
import { useQuranReaderStore } from "@/stores/quranReader";

/**
 * Whether the status bar may leave with the reader's bars. The choice is the
 * new reader's; the Classic reader always hides it.
 */
export const useReaderStatusBarHides = (): boolean => {
  const hideStatusBar = useQuranReaderStore((s) => s.hideStatusBar);
  const engineOn = useEngineOn();
  return !engineOn || hideStatusBar;
};
