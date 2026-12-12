import { useTranslation } from "react-i18next";

import { useContinuePlace } from "@/hooks/useContinuePlace";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { localizedSurahName } from "@/utils/surahName";

export type ListenSummary = {
  /** The line under the listening row's name. */
  status: string;
  /** The line as spoken, where its time would not read aloud. */
  spokenStatus?: string;
  /** True while it plays, false while paused, null while none is heard. */
  playing: boolean | null;
};

/** The surah in the player, the one to continue, or what Listening offers. */
export const useListenSummary = (): ListenSummary => {
  const { t } = useTranslation();
  const playerState = useQuranAudioStore((s) => s.playerState);
  const currentSurah = useQuranAudioStore((s) => s.currentSurah);
  const continuePlace = useContinuePlace();

  if (currentSurah !== null && playerState !== QURAN_PLAYER_STATE.IDLE) {
    const surah = localizedSurahName(currentSurah);
    // A loading surah is not heard yet, so it shows no playback mark.
    if (playerState === QURAN_PLAYER_STATE.LOADING) {
      return { status: t("tools.quranListen.preparing", { surah }), playing: null };
    }
    const paused = playerState === QURAN_PLAYER_STATE.PAUSED;
    return {
      status: t(paused ? "tools.quranListen.paused" : "tools.quranListen.nowPlaying", { surah }),
      playing: !paused,
    };
  }
  if (continuePlace) {
    return { status: continuePlace.summary, spokenStatus: continuePlace.spoken, playing: null };
  }
  return { status: t("tools.quranListen.never"), playing: null };
};
