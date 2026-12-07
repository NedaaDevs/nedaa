import { LISTEN_PLACE, PLACE_STATE } from "@/constants/QuranListen";
import { readListenVoices } from "@/services/quran-audio/listenVoices";
import { useQuranAudioStore } from "@/stores/quranAudio";
import {
  isSameRecording,
  isStopped,
  useListenPlaceStore,
  type ListenPlace,
  type StoppedPlace,
} from "@/stores/quranListenPlace";
import { QURAN_PLAYER_STATE, QURAN_QUEUE_KIND } from "@/types/quran-audio";

type AudioSnapshot = ReturnType<typeof useQuranAudioStore.getState>;

/** The whole surah sounding in Listen, as "recitation:surah", or null. */
const keyOf = (s: AudioSnapshot): string | null =>
  s.queue?.kind === QURAN_QUEUE_KIND.SURAH && s.currentSurah !== null
    ? `${s.queue.recitationId}:${s.currentSurah}`
    : null;

const sounding = (s: AudioSnapshot) =>
  s.playerState === QURAN_PLAYER_STATE.PLAYING || s.playerState === QURAN_PLAYER_STATE.PAUSED;

const pausedAtEnd = (s: AudioSnapshot) =>
  s.playerState === QURAN_PLAYER_STATE.PAUSED && s.duration > 0 && s.position >= s.duration;

/** Keeps the last whole surahs played in Listen and where each stopped. */
export const startListenPlaceRecorder = (): (() => void) => {
  const places = useListenPlaceStore.getState;
  // Reads the voice as the place is kept, so Continue has it when it shows.
  const record = (place: ListenPlace) => {
    places().record(place);
    readListenVoices([place.recitationId]);
  };
  // The surah whose stored position is its own, set by a sample after it
  // starts: the last surah's position is never taken for it.
  let live: string | null = null;

  // Where the snapshot's surah stands, with the length its entry already
  // knows when the player reports none.
  const placeOf = (s: AudioSnapshot): StoppedPlace | null => {
    if (!s.queue || s.currentSurah === null) return null;
    const recording = { recitationId: s.queue.recitationId, surah: s.currentSurah };
    const saved = places().recent.find((entry) => isSameRecording(entry, recording));
    const known = saved && isStopped(saved) ? saved.duration : null;
    return {
      ...recording,
      state: PLACE_STATE.STOPPED,
      position: s.position,
      duration: s.duration > 0 ? s.duration : known,
    };
  };

  // A place short of MIN_POSITION never replaces a saved one, so starting a
  // surah over keeps where it stopped until the new play has gone a while.
  const save = (snapshot: AudioSnapshot, always: boolean) => {
    const next = placeOf(snapshot);
    if (!next || next.position < LISTEN_PLACE.MIN_POSITION) return;
    const { recent } = places();
    const front = recent[0];
    const unmoved =
      front !== undefined &&
      isStopped(front) &&
      isSameRecording(front, next) &&
      Math.abs(next.position - front.position) < LISTEN_PLACE.SAVE_EVERY;
    if (always || !unmoved) record(next);
  };

  // The surah stopped sounding: keep where it stopped, or that it finished.
  // A stop short of MIN_POSITION is never an end, however short the surah.
  const finish = (snapshot: AudioSnapshot) => {
    const ended = placeOf(snapshot);
    if (!ended) return;
    const playedOut =
      ended.duration !== null &&
      ended.position >= LISTEN_PLACE.MIN_POSITION &&
      ended.duration - ended.position <= LISTEN_PLACE.END_SLACK;
    if (!playedOut) return save(snapshot, true);
    record({
      recitationId: ended.recitationId,
      surah: ended.surah,
      state: PLACE_STATE.FINISHED,
    });
  };

  return useQuranAudioStore.subscribe((next, prev) => {
    const nextKey = keyOf(next);
    const prevKey = keyOf(prev);

    if (live !== null && prevKey === live) {
      if (nextKey !== live || next.playerState === QURAN_PLAYER_STATE.IDLE) {
        finish(prev);
        live = null;
        return;
      }
      // A pause at the very end, as the timer leaves it, is a finish, whether
      // the pause or the end is reported first.
      if (pausedAtEnd(next)) {
        if (!pausedAtEnd(prev)) finish(next);
        return;
      }
      if (
        prev.playerState === QURAN_PLAYER_STATE.PLAYING &&
        next.playerState === QURAN_PLAYER_STATE.PAUSED
      ) {
        save(next, true);
        return;
      }
    }

    const sampled =
      nextKey !== null &&
      nextKey === prevKey &&
      sounding(prev) &&
      sounding(next) &&
      next.positionUpdatedAt !== prev.positionUpdatedAt;
    // Saved every few seconds too, so a killed app keeps a recent place.
    if (sampled) {
      live = nextKey;
      save(next, false);
    }
  });
};
