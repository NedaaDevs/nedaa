import { PLACE_STATE } from "@/constants/QuranListen";
import type { ListenVoice } from "@/services/quran-audio/listenVoices";
import type { FinishedPlace, StoppedPlace } from "@/stores/quranListenPlace";
import { QURAN_GRANULARITY, type QuranRecitation } from "@/types/quran-audio";

/** Recitation ids the listening tests play from. */
export const LISTEN_VOICE = {
  MINSHAWI: "minshawi-murattal",
  HUSARY: "husary-murattal",
} as const;

export const stoppedPlace = (surah: number, extra: Partial<StoppedPlace> = {}): StoppedPlace => ({
  recitationId: LISTEN_VOICE.MINSHAWI,
  surah,
  state: PLACE_STATE.STOPPED,
  position: 120,
  duration: 1000,
  ...extra,
});

export const finishedPlace = (
  surah: number,
  recitationId: string = LISTEN_VOICE.MINSHAWI
): FinishedPlace => ({ recitationId, surah, state: PLACE_STATE.FINISHED });

/** A voice the listening tests resolve a recitation id to. */
export const listenVoice = (recitationId: string): ListenVoice => {
  const recitation: QuranRecitation = {
    id: recitationId,
    style: "Murattal",
    riwayah: "hafs",
    granularity: QURAN_GRANULARITY.SURAH,
    basePath: `audio/${recitationId}/`,
    fileFormat: "mp3",
    ayahCount: 6236,
    bytesApprox: 0,
    published: true,
  };
  return {
    recitation,
    reciter: {
      id: recitationId,
      nameArabic: recitationId,
      nameEnglish: recitationId,
      recitations: [recitation],
    },
  };
};
