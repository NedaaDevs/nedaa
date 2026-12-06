import { create } from "zustand";

import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import type { QuranReciter, QuranRecitation } from "@/types/quran-audio";

/** A recitation with the reciter who recorded it. */
export type ListenVoice = { recitation: QuranRecitation; reciter: QuranReciter };

type ListenVoicesState = {
  /** Read voices by recitation id: null when the manifest has none; absent until read. */
  voices: Partial<Record<string, ListenVoice | null>>;
};

/** The voices the recently played surahs were heard in, read once per run. */
export const useListenVoices = create<ListenVoicesState>()(() => ({ voices: {} }));

const reading = new Set<string>();

const readVoice = async (id: string): Promise<ListenVoice | null> => {
  const recitation = await quranReciterRegistry.getRecitationById(id);
  const reciter = recitation ? await quranReciterRegistry.reciterOf(recitation.id) : null;
  return recitation && reciter ? { recitation, reciter } : null;
};

/** Reads each voice not yet read; one that cannot be read counts as none. */
export const readListenVoices = (ids: readonly string[]) => {
  for (const id of ids) {
    if (id in useListenVoices.getState().voices || reading.has(id)) continue;
    reading.add(id);
    void readVoice(id)
      .catch(() => null)
      .then((voice) => {
        reading.delete(id);
        useListenVoices.setState((s) => ({ voices: { ...s.voices, [id]: voice } }));
      });
  }
};
