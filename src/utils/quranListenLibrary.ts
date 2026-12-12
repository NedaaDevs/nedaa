import { LISTEN_PLACE } from "@/constants/QuranListen";
import type { ListenVoice } from "@/services/quran-audio/listenVoices";
import {
  isSameRecording,
  isStopped,
  type ListenPlace,
  type ListenRecording,
} from "@/stores/quranListenPlace";
import type { QuranRecitation } from "@/types/quran-audio";
import { ownEntry } from "@/utils/ownEntry";

/** Why a row cannot play now. */
export const LIBRARY_HOLD = {
  /** Offline and not on the device, or its voice could not be read. */
  CONNECTION: "connection",
  /** The catalogue no longer lists its voice. */
  VOICE_GONE: "voiceGone",
} as const;
export type LibraryHold = (typeof LIBRARY_HOLD)[keyof typeof LIBRARY_HOLD];

/** A surah in a voice, with where it plays from and whether it can play now. */
export type LibraryEntry = ListenRecording & {
  /** Null when the voice could not be read or is gone. */
  voice: ListenVoice | null;
  /** Seconds in to play from; null plays from the start. */
  position: number | null;
  /** It played to the end. */
  finished: boolean;
  /** Null when it can play now. */
  hold: LibraryHold | null;
};

export type LibraryContext = {
  voices: Partial<Record<string, ListenVoice | null>>;
  /** Voices whose last read failed, read again later. */
  failed: Partial<Record<string, true>>;
  offline: boolean;
  savedHere: (recitation: QuranRecitation, surah: number) => boolean;
};

// A stop in the first seconds plays from the start, as Continue treats it.
const resumeAt = (place: ListenPlace | undefined): number | null =>
  place && isStopped(place) && place.position >= LISTEN_PLACE.MIN_POSITION ? place.position : null;

const holdOf = (
  recording: ListenRecording,
  voice: ListenVoice | null,
  { failed, offline, savedHere }: LibraryContext
): LibraryHold | null => {
  if (!voice) {
    return ownEntry(failed, recording.recitationId)
      ? LIBRARY_HOLD.CONNECTION
      : LIBRARY_HOLD.VOICE_GONE;
  }
  return offline && !savedHere(voice.recitation, recording.surah) ? LIBRARY_HOLD.CONNECTION : null;
};

/** The saved, then the recent surahs; `loading` while a voice is unread. */
export const listenLibrary = (
  recent: readonly ListenPlace[],
  saved: readonly ListenRecording[],
  context: LibraryContext
): { later: LibraryEntry[]; recent: LibraryEntry[]; loading: boolean } => {
  const { voices } = context;
  const entry = (
    recording: ListenRecording,
    place: ListenPlace | undefined,
    finished: boolean
  ): LibraryEntry[] => {
    const voice = ownEntry(voices, recording.recitationId);
    if (voice === undefined) return [];
    const { recitationId, surah } = recording;
    const hold = holdOf(recording, voice, context);
    return [{ recitationId, surah, voice, position: resumeAt(place), finished, hold }];
  };

  return {
    loading: [...saved, ...recent].some((r) => ownEntry(voices, r.recitationId) === undefined),
    later: saved.flatMap((recording) =>
      entry(
        recording,
        recent.find((place) => isSameRecording(place, recording)),
        false
      )
    ),
    recent: recent.flatMap((place) => entry(place, place, !isStopped(place))),
  };
};
