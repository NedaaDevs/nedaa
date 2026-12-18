import { withPersistReadLog } from "@/utils/persistRead";
import { create } from "zustand";
import Storage from "expo-sqlite/kv-store";
import { createJSONStorage, persist } from "zustand/middleware";

import { LISTEN_PLACE, LISTEN_PLACE_STORE, PLACE_STATE } from "@/constants/QuranListen";
import { SURAH_COUNT } from "@/utils/surahStep";

/** A surah in the recording it played from. */
export type ListenRecording = { recitationId: string; surah: number };

/** A surah stopped part-way. */
export type StoppedPlace = ListenRecording & {
  state: typeof PLACE_STATE.STOPPED;
  /** Seconds into the surah. */
  position: number;
  /** The surah's length in seconds, or null when the player did not report it. */
  duration: number | null;
};

/** A surah played to its end; it plays from the start next time. */
export type FinishedPlace = ListenRecording & { state: typeof PLACE_STATE.FINISHED };

export type ListenPlace = StoppedPlace | FinishedPlace;

type ListenPlaceState = {
  /** The last surahs played, newest first, one per surah in a voice. */
  recent: ListenPlace[];
  /** Puts the surah first, replacing its older entry in the same voice. */
  record: (place: ListenPlace) => void;
};

export const isSameRecording = (a: ListenRecording, b: ListenRecording) =>
  a.recitationId === b.recitationId && a.surah === b.surah;

export const isStopped = (place: ListenPlace): place is StoppedPlace =>
  place.state === PLACE_STATE.STOPPED;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isSeconds = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

// A stored entry as a place, or null when its fields do not make one. An
// entry with no state is a stopped place.
const isSurah = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= SURAH_COUNT;

/** A stored entry as a surah in a voice, or null when it is not one. */
export const recordingOf = (value: unknown): ListenRecording | null => {
  if (!isObject(value)) return null;
  const { recitationId, surah } = value;
  return typeof recitationId === "string" && isSurah(surah) ? { recitationId, surah } : null;
};

const placeOf = (value: unknown): ListenPlace | null => {
  const recording = recordingOf(value);
  if (!recording || !isObject(value)) return null;
  const { recitationId, surah } = recording;
  const { state, position, duration } = value;
  if (state === PLACE_STATE.FINISHED) return { recitationId, surah, state };
  if ((state !== undefined && state !== PLACE_STATE.STOPPED) || !isSeconds(position)) return null;
  return {
    recitationId,
    surah,
    state: PLACE_STATE.STOPPED,
    position,
    duration: isSeconds(duration) && duration > 0 ? duration : null,
  };
};

/**
 * The places in a stored record, dropping any entry that is not one. A record
 * holding a single `place` reads as a list of that place.
 */
export const readRecent = (stored: unknown): ListenPlace[] => {
  if (!isObject(stored)) return [];
  const entries: unknown[] = Array.isArray(stored.recent) ? stored.recent : [stored.place];
  return entries
    .map(placeOf)
    .filter((place): place is ListenPlace => place !== null)
    .filter((place, i, all) => all.findIndex((p) => isSameRecording(p, place)) === i)
    .slice(0, LISTEN_PLACE.RECENT_MAX);
};

export const useListenPlaceStore = create<ListenPlaceState>()(
  persist(
    (set) => ({
      recent: [],
      record: (place) =>
        set((state) => ({
          recent: [place, ...state.recent.filter((e) => !isSameRecording(e, place))].slice(
            0,
            LISTEN_PLACE.RECENT_MAX
          ),
        })),
    }),
    withPersistReadLog({
      name: LISTEN_PLACE_STORE.NAME,
      storage: createJSONStorage(() => Storage),
      version: LISTEN_PLACE_STORE.VERSION,
      migrate: (stored) => ({ recent: readRecent(stored) }),
      // Every load is read through readRecent, so a damaged record loads as a list.
      merge: (stored, current) => ({ ...current, recent: readRecent(stored) }),
      partialize: (state) => ({ recent: state.recent }),
    })
  )
);
