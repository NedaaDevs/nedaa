import { useSavedPlacesStore } from "@/stores/savedPlaces";
import type { SavedPlace } from "@/types/places";

/** The saved place Today shows; null for the user's own. */
export const useTodayPlace = (): SavedPlace | null =>
  useSavedPlacesStore(({ places, shownId }) => places.find(({ id }) => id === shownId) ?? null);
