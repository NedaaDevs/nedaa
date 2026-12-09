import { useEffect } from "react";

import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";

// Holds the player paused on the seeded surah. The queue names the resolved
// recitation, as playSurah does, since Listen matches its rows against it.
export const useQuranListeningScreenshotSeed = () => {
  const seed = useScreenshotSeed("quran-listening");

  useEffect(() => {
    if (!seed) return;
    let alive = true;
    const apply = async () => {
      const { listenRecitationId } = useQuranAudioStore.getState();
      const resolved = await quranReciterRegistry
        .resolveListenRecitation(listenRecitationId)
        .catch(() => null);
      if (!alive) return;
      useQuranAudioStore.setState({
        listenReciterChosen: true,
        playerState: QURAN_PLAYER_STATE.PAUSED,
        currentSurah: seed.surah,
        currentAyah: null,
        queue: {
          kind: QURAN_QUEUE_KIND.SURAH,
          surah: seed.surah,
          fromAyah: 1,
          toAyah: seed.ayahCount,
          recitationId: resolved?.id ?? listenRecitationId,
        },
        position: seed.pausedAtSeconds,
        duration: seed.totalSeconds,
        positionUpdatedAt: Date.now(),
        positionRate: 0,
        playError: null,
      });
    };
    // The stored reciter loads from disk; read it once it has.
    const { persist } = useQuranAudioStore;
    let unsubscribe: (() => void) | undefined;
    if (persist.hasHydrated()) void apply();
    else unsubscribe = persist.onFinishHydration(() => void apply());
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, [seed]);
};
