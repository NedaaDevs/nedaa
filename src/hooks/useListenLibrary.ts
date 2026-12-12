import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { savedOnDevice } from "@/hooks/useContinuePlace";
import { useIsOffline } from "@/hooks/useIsOffline";
import { readListenVoices, useListenVoices } from "@/services/quran-audio/listenVoices";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranDownloadStore } from "@/stores/quranDownload";
import { useListenPlaceStore } from "@/stores/quranListenPlace";
import { useListenSavedStore } from "@/stores/quranListenSaved";
import {
  LIBRARY_HOLD,
  listenLibrary,
  type LibraryEntry,
  type LibraryHold,
} from "@/utils/quranListenLibrary";
import { spokenPlaybackTime } from "@/utils/playbackTime";
import { recitationStyleKey } from "@/utils/quranListen";
import { localizedSurahName } from "@/utils/surahName";

/** The line a held row shows, by why it is held. */
export const LIBRARY_HOLD_KEY = {
  [LIBRARY_HOLD.CONNECTION]: "quran.listen.saved.needsConnection",
  [LIBRARY_HOLD.VOICE_GONE]: "quran.listen.saved.voiceGone",
} as const satisfies Record<LibraryHold, string>;

/** A row's voice, named for showing; null when the voice could not be read. */
export type LibraryRowVoice = { reciter: string; style: string };

export type LibraryRow = Omit<LibraryEntry, "voice"> & {
  key: string;
  voice: LibraryRowVoice | null;
  /** The row as spoken: surah, voice, place, and why it waits. */
  spoken: string;
  /** Plays the row; a held row has none. */
  play: (() => void) | null;
};

export type ListenLibrary = { later: LibraryRow[]; recent: LibraryRow[]; loading: boolean };

/** The saved surahs and the last ten played, ready to show and play. */
export const useListenLibrary = (): ListenLibrary => {
  const { t, i18n } = useTranslation();
  const offline = useIsOffline();
  const recent = useListenPlaceStore((s) => s.recent);
  const saved = useListenSavedStore((s) => s.saved);
  const voices = useListenVoices((s) => s.voices);
  const failed = useListenVoices((s) => s.failed);
  const revision = useQuranDownloadStore((s) => s.revision);

  // Runs on each mount too, so a voice that failed is read again on a later open.
  useEffect(() => {
    readListenVoices([...saved, ...recent].map((entry) => entry.recitationId));
  }, [saved, recent]);

  const library = listenLibrary(recent, saved, {
    voices,
    failed,
    offline,
    savedHere: (recitation, surah) => savedOnDevice(recitation, surah, revision),
  });

  const row = (entry: LibraryEntry): LibraryRow => {
    const { voice, surah, position, finished, hold } = entry;
    const key = `${entry.recitationId}:${surah}`;
    const name = t("a11y.quran.surah", { name: localizedSurahName(surah) });
    const held = hold ? t(LIBRARY_HOLD_KEY[hold]) : null;
    if (!voice) {
      // The stored entry holds only the recitation id: no reciter name to show.
      const spoken = held ? t("a11y.sentences", { first: name, second: held }) : name;
      return { ...entry, key, voice: null, spoken, play: null };
    }
    const reciter = quranReciterRegistry.localizedName(voice.reciter, i18n.language);
    const style = t(recitationStyleKey(voice.recitation.style), voice.recitation.style);
    const place = finished
      ? t("a11y.quran.listen.saved.finished")
      : position === null
        ? t("a11y.quran.listen.saved.fromStart")
        : t("a11y.quran.listen.saved.from", { time: spokenPlaybackTime(position, t) });
    const said = [
      t("a11y.quran.listen.reciterControl", { name: reciter, style }),
      place,
    ].reduce<string>((first, second) => t("a11y.join", { first, second }), name);
    return {
      ...entry,
      key,
      voice: { reciter, style },
      spoken: held ? t("a11y.sentences", { first: said, second: held }) : said,
      play: held
        ? null
        : () => void quranAudioPlayer.playSurah(surah, voice.recitation, position ?? undefined),
    };
  };

  return {
    later: library.later.map(row),
    recent: library.recent.map(row),
    loading: library.loading,
  };
};
