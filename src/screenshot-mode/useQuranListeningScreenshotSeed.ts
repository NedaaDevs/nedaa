import { useEffect } from "react";

import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranDownloadStore } from "@/stores/quranDownload";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";

// Holds the player on the seeded surah. The queue names the resolved
// recitation, as playSurah does, since Listen matches its rows against it.
// Listen reads saved surahs from disk as it opens; the seed's list outlasts it.
export const useQuranListeningScreenshotSeed = () => {
  const seed = useScreenshotSeed("quran-listening");

  useEffect(() => {
    if (!seed) return;
    let alive = true;
    let unsaved: (() => void) | undefined;
    const holdSaved = (recitationId: string, saved: readonly number[]) => {
      const downloaded = [...saved];
      const put = () => useQuranDownloadStore.setState({ recitationId, downloaded });
      put();
      unsaved = useQuranDownloadStore.subscribe((state) => {
        if (state.recitationId !== recitationId || state.downloaded !== downloaded) put();
      });
    };
    const apply = async () => {
      const { listenRecitationId } = useQuranAudioStore.getState();
      const resolved = await quranReciterRegistry
        .resolveListenRecitation(listenRecitationId)
        .catch(() => null);
      if (!alive) return;
      const recitationId = resolved?.id ?? listenRecitationId;
      if (seed.saved) holdSaved(recitationId, seed.saved);
      useQuranAudioStore.setState({
        listenReciterChosen: true,
        playerState: seed.playing ? QURAN_PLAYER_STATE.PLAYING : QURAN_PLAYER_STATE.PAUSED,
        currentSurah: seed.surah,
        currentAyah: null,
        queue: {
          kind: QURAN_QUEUE_KIND.SURAH,
          surah: seed.surah,
          fromAyah: 1,
          toAyah: seed.ayahCount,
          recitationId,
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
      unsaved?.();
    };
  }, [seed]);
};
