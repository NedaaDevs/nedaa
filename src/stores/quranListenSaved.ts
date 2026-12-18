import { withPersistReadLog } from "@/utils/persistRead";
import { create } from "zustand";
import Storage from "expo-sqlite/kv-store";
import { createJSONStorage, persist } from "zustand/middleware";

import { LISTEN_SAVED_STORE } from "@/constants/QuranListen";
import { isSameRecording, recordingOf, type ListenRecording } from "@/stores/quranListenPlace";

type ListenSavedState = {
  /** Surahs kept for later, each in its voice, the latest saved first. */
  saved: ListenRecording[];
  /** Saves the surah in that voice, or unsaves it when it is saved. */
  toggle: (recording: ListenRecording) => void;
  remove: (recording: ListenRecording) => void;
};

export const isSaved = (saved: readonly ListenRecording[], recording: ListenRecording) =>
  saved.some((entry) => isSameRecording(entry, recording));

/** The saved entries in a stored record, dropping any that is not one. */
const readSaved = (stored: unknown): ListenRecording[] => {
  const entries =
    typeof stored === "object" && stored !== null && "saved" in stored ? stored.saved : null;
  if (!Array.isArray(entries)) return [];
  return entries
    .map(recordingOf)
    .filter((entry): entry is ListenRecording => entry !== null)
    .filter((entry, i, all) => all.findIndex((e) => isSameRecording(e, entry)) === i);
};

const without = (saved: ListenRecording[], recording: ListenRecording) =>
  saved.filter((entry) => !isSameRecording(entry, recording));

export const useListenSavedStore = create<ListenSavedState>()(
  persist(
    (set) => ({
      saved: [],
      toggle: (recording) =>
        set(({ saved }) => ({
          saved: isSaved(saved, recording)
            ? without(saved, recording)
            : [{ recitationId: recording.recitationId, surah: recording.surah }, ...saved],
        })),
      remove: (recording) => set(({ saved }) => ({ saved: without(saved, recording) })),
    }),
    withPersistReadLog({
      name: LISTEN_SAVED_STORE.NAME,
      storage: createJSONStorage(() => Storage),
      version: LISTEN_SAVED_STORE.VERSION,
      // Each load goes through readSaved, so a damaged record loads as a list.
      merge: (stored, current) => ({ ...current, saved: readSaved(stored) }),
      partialize: (state) => ({ saved: state.saved }),
    })
  )
);
