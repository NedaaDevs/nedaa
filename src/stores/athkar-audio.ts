import { withPersistReadLog } from "@/utils/persistRead";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { create } from "zustand";
import { persist, createJSONStorage, devtools } from "zustand/middleware";
import Storage from "expo-sqlite/kv-store";

import { PLAYBACK_MODE } from "@/constants/AthkarAudio";
import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";

import type {
  AthkarAudioState,
  AthkarAudioActions,
  PlaybackMode,
  RepeatLimit,
  DownloadStatus,
} from "@/types/athkar-audio";

type AthkarAudioStore = AthkarAudioState & AthkarAudioActions;

const initialPlaybackState: Pick<AthkarAudioState, "position" | "duration"> = {
  position: 0,
  duration: 0,
};

export const useAthkarAudioStore = create<AthkarAudioStore>()(
  devtools(
    persist(
      (set, get) => ({
        // Persisted settings
        playbackMode: PLAYBACK_MODE.OFF as PlaybackMode,
        selectedReciterId: null,
        repeatLimit: "all" as RepeatLimit,
        onboardingCompleted: false,
        playbackRate: AUDIO_NORMAL_RATE,

        // Runtime playback state
        ...initialPlaybackState,

        // Runtime download state
        downloads: {},
        downloadProgress: {},
        totalStorageUsed: 0,

        // --- State setters ---
        setPosition: (position: number) => set({ position }),
        setDuration: (duration: number) => set({ duration }),

        // --- Settings actions ---
        setPlaybackMode: (mode: PlaybackMode) => set({ playbackMode: mode }),

        selectReciter: (id: string) => {
          set({ selectedReciterId: id, ...initialPlaybackState });
        },

        setRepeatLimit: (limit: RepeatLimit) => set({ repeatLimit: limit }),
        setOnboardingCompleted: (completed: boolean) => set({ onboardingCompleted: completed }),
        setPlaybackRate: (rate: number) => set({ playbackRate: rate }),

        // --- Download actions ---
        setDownloadStatus: (thikrId: string, status: DownloadStatus) =>
          set((state) => ({
            downloads: { ...state.downloads, [thikrId]: status },
          })),

        setDownloadProgress: (thikrId: string, progress: number) =>
          set((state) => ({
            downloadProgress: { ...state.downloadProgress, [thikrId]: progress },
          })),

        setTotalStorageUsed: (bytes: number) => set({ totalStorageUsed: bytes }),

        clearDownloads: () => set({ downloads: {}, downloadProgress: {} }),
      }),
      withPersistReadLog({
        name: PERSIST_STORE.ATHKAR_AUDIO,
        storage: createJSONStorage(() => Storage),
        partialize: (state) => ({
          playbackMode: state.playbackMode,
          selectedReciterId: state.selectedReciterId,
          repeatLimit: state.repeatLimit,
          onboardingCompleted: state.onboardingCompleted,
          playbackRate: state.playbackRate,
        }),
        // Only keys the store has load; a saved record may hold retired settings.
        merge: (persisted, current) => {
          const saved = typeof persisted === "object" && persisted !== null ? persisted : {};
          const known = Object.fromEntries(Object.entries(saved).filter(([key]) => key in current));
          return { ...current, ...known };
        },
      })
    ),
    { name: "athkar-audio-store" }
  )
);
