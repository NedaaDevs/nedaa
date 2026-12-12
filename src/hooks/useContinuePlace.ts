import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { LISTEN_PLACE } from "@/constants/QuranListen";
import { useIsOffline } from "@/hooks/useIsOffline";
import {
  readListenVoices,
  useListenVoices,
  type ListenVoice,
} from "@/services/quran-audio/listenVoices";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranDownloadStore } from "@/stores/quranDownload";
import {
  isSameRecording,
  isStopped,
  useListenPlaceStore,
  type ListenPlace,
  type ListenRecording,
  type StoppedPlace,
} from "@/stores/quranListenPlace";
import { QURAN_PLAYER_STATE, type QuranRecitation } from "@/types/quran-audio";
import { ownEntry } from "@/utils/ownEntry";
import { formatPlaybackTime, spokenPlaybackTime } from "@/utils/playbackTime";
import { recitationStyleKey } from "@/utils/quranListen";
import { localizedSurahName } from "@/utils/surahName";

export type ContinuePlace = StoppedPlace & {
  reciter: string;
  /** The recitation style's label, such as Murattal. */
  style: string;
  /** "Continue Al-Kahf from 12:40", for a line that names the surah. */
  summary: string;
  /** "Continue Surah Al-Kahf from 12 minutes 40 seconds", for a screen reader. */
  spoken: string;
  resume: () => void;
};

type ContinueContext = {
  voices: Partial<Record<string, ListenVoice | null>>;
  /** The surah in the player, which Continue never offers. */
  playing: ListenRecording | null;
  offline: boolean;
  savedHere: (recitation: QuranRecitation, surah: number) => boolean;
};

// What Continue offers: the newest stopped place that passes every check.
// Undefined while its voice is unread, so no later entry flashes in first.
type Continuable = { place: StoppedPlace; voice: ListenVoice };

const sameAnswer = (a: Continuable | null | undefined, b: Continuable | null | undefined) =>
  a === b || (!!a && !!b && a.place === b.place && a.voice === b.voice);

export const continuable = (
  recent: readonly ListenPlace[],
  { voices, playing, offline, savedHere }: ContinueContext
): Continuable | null | undefined => {
  for (const place of recent) {
    if (!isStopped(place) || place.position < LISTEN_PLACE.MIN_POSITION) continue;
    if (playing && isSameRecording(playing, place)) continue;
    const voice = ownEntry(voices, place.recitationId);
    if (voice === undefined) return undefined;
    if (voice === null) continue;
    if (offline && !savedHere(voice.recitation, place.surah)) continue;
    return { place, voice };
  }
  return null;
};

// Takes the download revision so a memoized render reads the disk again.
export const savedOnDevice = (recitation: QuranRecitation, surah: number, _revision: number) =>
  quranAudioDownload.getSurahFilePath(recitation.id, surah, recitation.fileFormat) !== null;

/** The surah to carry on from, in its voice; undefined until a first answer. */
export const useContinuePlace = (): ContinuePlace | null | undefined => {
  const { t, i18n } = useTranslation();
  const offline = useIsOffline();
  const recent = useListenPlaceStore((s) => s.recent);
  const voices = useListenVoices((s) => s.voices);
  const currentSurah = useQuranAudioStore((s) => s.currentSurah);
  const playerState = useQuranAudioStore((s) => s.playerState);
  const playingVoice = useQuranAudioStore((s) => s.queue?.recitationId ?? null);
  const revision = useQuranDownloadStore((s) => s.revision);

  useEffect(() => {
    readListenVoices(recent.map((place) => place.recitationId));
  }, [recent]);

  const playing =
    playerState !== QURAN_PLAYER_STATE.IDLE && currentSurah !== null && playingVoice !== null
      ? { recitationId: playingVoice, surah: currentSurah }
      : null;
  const answer = continuable(recent, {
    voices,
    playing,
    offline,
    savedHere: (recitation, surah) => savedOnDevice(recitation, surah, revision),
  });
  // While a voice is read, the last answer stands, so nothing flickers.
  const [settled, setSettled] = useState<Continuable | null | undefined>(answer);
  if (answer !== undefined && !sameAnswer(answer, settled)) setSettled(answer);
  const found = answer === undefined ? settled : answer;

  if (!found) return found;
  const { place, voice } = found;
  const surah = localizedSurahName(place.surah);
  return {
    ...place,
    reciter: quranReciterRegistry.localizedName(voice.reciter, i18n.language),
    style: t(recitationStyleKey(voice.recitation.style), voice.recitation.style),
    summary: t("tools.quranListen.continue", {
      surah,
      time: formatPlaybackTime(place.position),
    }),
    spoken: t("a11y.quran.listen.continue", {
      surah,
      time: spokenPlaybackTime(place.position, t),
    }),
    resume: () => void quranAudioPlayer.playSurah(place.surah, voice.recitation, place.position),
  };
};
