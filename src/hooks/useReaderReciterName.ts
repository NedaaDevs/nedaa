import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";

/** The reader's reciter by name in the app's language; null until it loads. */
export const useReaderReciterName = (): string | null => {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const recitationId = useQuranAudioStore((s) => s.readerRecitationId);
  const key = `${recitationId}#${language}`;
  const [found, setFound] = useState<{ key: string; name: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    void quranReciterRegistry.reciterOf(recitationId).then((reciter) => {
      if (!alive) return;
      const name = reciter ? quranReciterRegistry.localizedName(reciter, language) : null;
      setFound({ key, name });
    });
    return () => {
      alive = false;
    };
  }, [recitationId, language, key]);

  // A name for an earlier reciter or language is not shown.
  return found?.key === key ? found.name : null;
};
