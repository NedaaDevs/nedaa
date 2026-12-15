import { useShallow } from "zustand/react/shallow";

import { useQuranAudioStore } from "@/stores/quranAudio";
import { isReaderQueue, QURAN_PLAYER_STATE } from "@/types/quran-audio";
import type { AyahRef } from "@/utils/mushafAddress";

// The ayah the reader's own recitation is on, paused included; null when
// nothing plays, when the Listen screen plays, or before the ayah is known.
export const useRecitation = (): AyahRef | null => {
  const { kind, state, surah, ayah } = useQuranAudioStore(
    useShallow((s) => ({
      kind: s.queue?.kind,
      state: s.playerState,
      surah: s.currentSurah,
      ayah: s.currentAyah,
    }))
  );
  if (!isReaderQueue(kind) || state === QURAN_PLAYER_STATE.IDLE) return null;
  if (surah == null || ayah == null) return null;
  return { surah, ayah };
};
