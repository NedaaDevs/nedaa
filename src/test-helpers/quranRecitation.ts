import { useQuranAudioStore } from "@/stores/quranAudio";
import {
  QURAN_PLAYER_STATE,
  QURAN_QUEUE_KIND,
  type QuranPlayerState,
  type QuranQueueKind,
} from "@/types/quran-audio";

type Play = {
  surah: number;
  fromAyah: number;
  toAyah?: number;
  kind?: QuranQueueKind;
  state?: QuranPlayerState;
};

// The audio store as the player leaves it once a play has started: a new
// queue, on its first ayah, with the reader's own recitation.
export const playState = ({
  surah,
  fromAyah,
  toAyah = fromAyah,
  kind = QURAN_QUEUE_KIND.FROM_HERE,
  state = QURAN_PLAYER_STATE.PLAYING,
}: Play) => ({
  playerState: state,
  currentSurah: surah,
  currentAyah: fromAyah,
  queue: {
    kind,
    surah,
    fromAyah,
    toAyah,
    recitationId: useQuranAudioStore.getState().readerRecitationId,
  },
});
