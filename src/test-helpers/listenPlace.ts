import { PLACE_STATE } from "@/constants/QuranListen";
import type { FinishedPlace, StoppedPlace } from "@/stores/quranListenPlace";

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
