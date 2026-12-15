import { useEffect, useState } from "react";

import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { useQuranAudioStore } from "@/stores/quranAudio";

/** Whether the reader's reciter has a file per ayah, as a Repeat needs. */
export const useCanRepeat = (): boolean => {
  const recitationId = useQuranAudioStore((s) => s.readerRecitationId);
  const [canRepeat, setCanRepeat] = useState(false);
  useEffect(() => {
    let live = true;
    void quranAudioPlayer
      .canRepeat()
      .catch(() => false)
      .then((can) => live && setCanRepeat(can));
    return () => {
      live = false;
    };
  }, [recitationId]);
  return canRepeat;
};
