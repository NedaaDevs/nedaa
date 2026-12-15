import { useEffect } from "react";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useIsFocused } from "expo-router";

import { AUTO_SCROLL_AWAKE_TAG } from "@/constants/Quran";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("quran-reader");

/** Keeps the screen awake while auto-scroll plays on the reader in view. */
export const useAutoScrollAwake = (playing: boolean) => {
  const awake = useIsFocused() && playing;
  useEffect(() => {
    if (!awake) return;
    activateKeepAwakeAsync(AUTO_SCROLL_AWAKE_TAG).catch((error: unknown) =>
      log.w("KeepAwake", `keep awake failed: ${String(error)}`)
    );
    return () => {
      deactivateKeepAwake(AUTO_SCROLL_AWAKE_TAG).catch((error: unknown) =>
        log.w("KeepAwake", `release failed: ${String(error)}`)
      );
    };
  }, [awake]);
};
