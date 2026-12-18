import { withPersistReadLog } from "@/utils/persistRead";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { create } from "zustand";
import Storage from "expo-sqlite/kv-store";
import { createJSONStorage, persist } from "zustand/middleware";

import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { QURAN_PLAYBACK_RATES } from "@/constants/QuranListen";
import {
  QURAN_PLAYER_STATE,
  QURAN_LISTEN_MODE,
  type QuranPlayError,
  type QuranPlayerState,
  type QuranListenMode,
  type QuranQueueDescriptor,
  type QuranQueueKind,
} from "@/types/quran-audio";
import type { RepeatChoice } from "@/services/quran-audio/repeatPlan";

/** A Repeat that plays: the choice and the round it is on, of rounds or null. */
export type QuranRepeatRound = { choice: RepeatChoice; round: number; rounds: number | null };

type QuranAudioState = {
  // Reader (ayah) and Listen (gapless) keep separate selections so a Listen pick
  // can't bind a gapless recitation to the reader — which needs per-ayah/word.
  readerRecitationId: string;
  listenRecitationId: string;
  /** Whether the person has picked a Listen reciter; false shows the first visit. */
  listenReciterChosen: boolean;
  listenMode: QuranListenMode;
  /** The speed of every Quran recitation, kept across launches. */
  playbackRate: number;
  playerState: QuranPlayerState;
  currentSurah: number | null;
  currentAyah: number | null;
  queue: QuranQueueDescriptor | null;
  repeat: QuranRepeatRound | null;
  following: boolean;
  position: number;
  duration: number;
  // Wall-clock (epoch ms) of the last position update, so the UI can interpolate
  // smoothly between nitro's coarse progress ticks.
  positionUpdatedAt: number;
  // How fast the position moves on from that moment: seconds of audio a second.
  positionRate: number;
  syntheticResume: boolean;
  // A report has arrived since the queue, ayah or repeat round changed.
  ayahPositionReady: boolean;
  // Counts the seeks, so a listener tells one from a late report.
  seekVersion: number;
  // A surah that failed to play, kept after teardown so the player can say so;
  // a reader play's failure names its queue and the voice that failed.
  playError: {
    surah: number;
    kind: QuranPlayError;
    queue?: QuranQueueKind;
    recitationId?: string;
  } | null;
  // Whether the sounding file is on the phone rather than streamed.
  fromDevice: boolean;

  setReaderRecitation: (id: string) => void;
  setListenRecitation: (id: string) => void;
  setListenMode: (mode: QuranListenMode) => void;
  setPlaybackRate: (rate: number) => void;
  setPlayerState: (state: QuranPlayerState) => void;
  setCurrentAyah: (surah: number, ayah: number) => void;
  setQueue: (queue: QuranQueueDescriptor | null) => void;
  setRepeat: (repeat: QuranRepeatRound | null) => void;
  setFollowing: (on: boolean) => void;
  setPosition: (position: number) => void;
  setDuration: (duration: number) => void;
  setProgress: (
    position: number,
    duration: number,
    updatedAt: number,
    rate: number,
    seeked?: boolean
  ) => void;
  setPlayError: (error: QuranAudioState["playError"]) => void;
  setFromDevice: (fromDevice: boolean) => void;
  resetPlayback: () => void;
};

type ProgressClock = Pick<
  QuranAudioState,
  "playerState" | "position" | "duration" | "positionUpdatedAt" | "positionRate"
>;

// The position the audio has reached by `now`: the last report moved on at its
// rate while the audio plays, capped at the track's end. A stopped or unreported
// clock stays where it is.
const reachedPosition = (state: ProgressClock, now: number): number => {
  if (state.playerState !== QURAN_PLAYER_STATE.PLAYING || state.positionUpdatedAt <= 0) {
    return state.position;
  }
  const moved = ((now - state.positionUpdatedAt) * state.positionRate) / 1000;
  const end = state.duration > 0 ? state.duration : Infinity;
  return Math.min(state.position + Math.max(moved, 0), end);
};

export const useQuranAudioStore = create<QuranAudioState>()(
  persist(
    (set) => ({
      readerRecitationId: "minshawi-murattal",
      listenRecitationId: "minshawi-murattal",
      listenReciterChosen: false,
      listenMode: QURAN_LISTEN_MODE.STOP,
      playbackRate: AUDIO_NORMAL_RATE,
      playerState: QURAN_PLAYER_STATE.IDLE,
      currentSurah: null,
      currentAyah: null,
      queue: null,
      repeat: null,
      following: true,
      position: 0,
      duration: 0,
      positionUpdatedAt: 0,
      positionRate: AUDIO_NORMAL_RATE,
      syntheticResume: false,
      ayahPositionReady: false,
      seekVersion: 0,
      playError: null,
      fromDevice: false,

      setReaderRecitation: (readerRecitationId) => set({ readerRecitationId }),
      setListenRecitation: (listenRecitationId) =>
        set({ listenRecitationId, listenReciterChosen: true }),
      setListenMode: (listenMode) => set({ listenMode }),
      // While the audio plays, the position moves on at the new speed from now.
      setPlaybackRate: (playbackRate) =>
        set((state) => {
          if (state.playerState !== QURAN_PLAYER_STATE.PLAYING || state.positionUpdatedAt <= 0) {
            return { playbackRate };
          }
          const now = Date.now();
          const position = reachedPosition(state, now);
          return { playbackRate, position, positionUpdatedAt: now, positionRate: playbackRate };
        }),
      // Audio that stops keeps the position it reached, not its last report, which
      // trails by up to a report interval; a resume or stall reads on from there.
      setPlayerState: (playerState) =>
        set((state) => {
          if (
            state.playerState !== QURAN_PLAYER_STATE.PLAYING ||
            playerState === QURAN_PLAYER_STATE.PLAYING
          ) {
            return { playerState };
          }
          const now = Date.now();
          return { playerState, position: reachedPosition(state, now), positionUpdatedAt: now };
        }),
      setCurrentAyah: (currentSurah, currentAyah) =>
        set((state) => ({
          currentSurah,
          currentAyah,
          ayahPositionReady:
            state.currentSurah === currentSurah &&
            state.currentAyah === currentAyah &&
            state.ayahPositionReady,
        })),
      setQueue: (queue) => set({ queue, ayahPositionReady: false }),
      setRepeat: (repeat) =>
        set((state) => ({
          repeat,
          ayahPositionReady:
            (repeat == null || repeat.round === state.repeat?.round) && state.ayahPositionReady,
        })),
      setFollowing: (following) => set({ following }),
      setPosition: (position) => set({ position }),
      setDuration: (duration) => set({ duration }),
      setProgress: (position, duration, positionUpdatedAt, positionRate, seeked = false) =>
        set((state) => ({
          position,
          duration,
          positionUpdatedAt,
          positionRate,
          syntheticResume: false,
          ayahPositionReady: true,
          seekVersion: state.seekVersion + Number(seeked),
        })),
      setPlayError: (playError) => set({ playError }),
      setFromDevice: (fromDevice) => set({ fromDevice }),
      resetPlayback: () =>
        set({
          playerState: QURAN_PLAYER_STATE.IDLE,
          currentSurah: null,
          currentAyah: null,
          queue: null,
          repeat: null,
          following: true,
          position: 0,
          duration: 0,
          positionUpdatedAt: 0,
          positionRate: AUDIO_NORMAL_RATE,
          syntheticResume: false,
          ayahPositionReady: false,
          playError: null,
          fromDevice: false,
        }),
    }),
    withPersistReadLog({
      name: PERSIST_STORE.QURAN_AUDIO,
      storage: createJSONStorage(() => Storage),
      version: 2,
      // Saved state from before version 1 counts as a chosen reciter; before
      // version 2 it had no speed, so it plays at the normal one.
      migrate: (persisted, version) => {
        let state = persisted as object;
        if (version < 1) state = { ...state, listenReciterChosen: true };
        if (version < 2) state = { ...state, playbackRate: AUDIO_NORMAL_RATE };
        return state as QuranAudioState;
      },
      // A saved speed the player does not offer plays at the normal one.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<QuranAudioState>;
        const offered = QURAN_PLAYBACK_RATES.some((rate) => rate === saved.playbackRate);
        return {
          ...current,
          ...saved,
          playbackRate: offered ? (saved.playbackRate as number) : AUDIO_NORMAL_RATE,
        };
      },
      // Only preferences persist; transient playback state never does.
      partialize: (state) => ({
        readerRecitationId: state.readerRecitationId,
        listenRecitationId: state.listenRecitationId,
        listenReciterChosen: state.listenReciterChosen,
        listenMode: state.listenMode,
        playbackRate: state.playbackRate,
      }),
    })
  )
);

/** Whether the Quran player shows: something plays, or a play failed. */
export const quranPlayerShows = (s: QuranAudioState) =>
  (s.playError?.surah ?? s.currentSurah) !== null &&
  !(s.playerState === QURAN_PLAYER_STATE.IDLE && !s.playError);
