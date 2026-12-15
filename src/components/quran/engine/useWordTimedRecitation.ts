import { useEffect, useState } from "react";

import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { hasWordTimings, isReaderEligible, type QuranRecitation } from "@/types/quran-audio";

// The playing or reader recitation, when its timings light words.
export const useWordTimedRecitation = (enabled: boolean): QuranRecitation | null => {
  const id = useQuranAudioStore((s) =>
    enabled ? (s.queue?.recitationId ?? s.readerRecitationId) : null
  );
  const [recitation, setRecitation] = useState<QuranRecitation | null>(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    void quranReciterRegistry.getRecitationById(id).then((found) => {
      if (live)
        setRecitation(found && isReaderEligible(found) && hasWordTimings(found) ? found : null);
    });
    return () => {
      live = false;
    };
  }, [id]);

  return recitation?.id === id ? recitation : null;
};
