import { create } from "zustand";

import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import type { QuranReciter, QuranRecitation } from "@/types/quran-audio";
import { ownEntry, withEntry, withoutEntry } from "@/utils/ownEntry";

/** A recitation with the reciter who recorded it. */
export type ListenVoice = { recitation: QuranRecitation; reciter: QuranReciter };

type ListenVoicesState = {
  /** Read voices by recitation id: null when none was found; absent until read. */
  voices: Partial<Record<string, ListenVoice | null>>;
  /** Ids whose catalogue could not be read; the next read tries again. */
  failed: Partial<Record<string, true>>;
};

/** The voices the saved and recent surahs play in. */
export const useListenVoices = create<ListenVoicesState>()(() => ({ voices: {}, failed: {} }));

const reading = new Set<string>();

/** Null when the catalogue lacks the voice; throws when it cannot be read. */
const readVoice = async (id: string): Promise<ListenVoice | null> => {
  // One read answers both, so a failed fetch never passes for "not listed".
  const reciters = await quranReciterRegistry.fetchReciters();
  // An empty catalogue means the manifest fetch failed, not that it lacks the voice.
  if (reciters.length === 0) throw new Error(`catalogue unreadable for ${id}`);
  for (const reciter of reciters) {
    const recitation = reciter.recitations.find((r) => r.id === id);
    if (recitation) return { recitation, reciter };
  }
  return null;
};

const settle = (id: string, voice: ListenVoice | null, failed: boolean) => {
  reading.delete(id);
  useListenVoices.setState((s) => ({
    voices: withEntry(s.voices, id, voice),
    failed: failed ? withEntry(s.failed, id, true) : withoutEntry(s.failed, id),
  }));
};

/** Reads each voice not yet read, and again each whose last read failed. */
export const readListenVoices = (ids: readonly string[]) => {
  const { voices, failed } = useListenVoices.getState();
  for (const id of ids) {
    if (reading.has(id) || (Object.hasOwn(voices, id) && !ownEntry(failed, id))) continue;
    reading.add(id);
    void readVoice(id).then(
      (voice) => settle(id, voice, false),
      () => settle(id, null, true)
    );
  }
};
