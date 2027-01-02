import { create } from "zustand";
import Storage from "expo-sqlite/kv-store";
import { createJSONStorage, persist } from "zustand/middleware";

import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { MAX_SAVED_PLACES } from "@/constants/Places";
import type { SavedPlace } from "@/types/places";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { withPersistReadLog } from "@/utils/persistRead";

/** What is known of a place's times; no entry yet means they are loading. */
export type PlaceTimes = { days: DayPrayerTimes[]; failed: boolean };

type SavedPlacesState = {
  /** The places kept beside the user's own, in the order they were added. */
  places: SavedPlace[];
  /** Each place's times by id, read from the database. */
  times: Record<string, PlaceTimes>;
  /** The place Today shows; null for the user's own. */
  shownId: string | null;
  /** Adds the place at `index`, or last; false when the list is full. */
  add: (place: SavedPlace, index?: number) => boolean;
  remove: (id: string) => void;
  /** Sets a place's times; null while they load again. */
  setTimes: (id: string, times: PlaceTimes | null) => void;
  show: (id: string | null) => void;
};

const without = (times: Record<string, PlaceTimes>, id: string) =>
  Object.fromEntries(Object.entries(times).filter(([key]) => key !== id));

export const useSavedPlacesStore = create<SavedPlacesState>()(
  persist(
    (set, get) => ({
      places: [],
      times: {},
      shownId: null,
      add: (place, index = get().places.length) => {
        const { places } = get();
        if (places.some(({ id }) => id === place.id)) return true;
        if (places.length >= MAX_SAVED_PLACES) return false;
        set({ places: [...places.slice(0, index), place, ...places.slice(index)] });
        return true;
      },
      remove: (id) =>
        set(({ places, times, shownId }) => ({
          places: places.filter((place) => place.id !== id),
          times: without(times, id),
          shownId: shownId === id ? null : shownId,
        })),
      setTimes: (id, next) =>
        set(({ places, times }) => {
          // The place can be removed while its times load.
          if (!next || !places.some((place) => place.id === id)) {
            return { times: without(times, id) };
          }
          return { times: { ...times, [id]: next } };
        }),
      show: (id) => set({ shownId: id }),
    }),
    withPersistReadLog({
      name: PERSIST_STORE.SAVED_PLACES,
      storage: createJSONStorage(() => Storage),
      partialize: ({ places }) => ({ places }),
    })
  )
);
