import { useSavedPlacesStore } from "@/stores/savedPlaces";

type PlacePages = {
  /** Each page's place id, the user's own (null) first. */
  ids: (string | null)[];
  index: number;
  /** Shows the page at `index`; one past either end is ignored. */
  turnTo: (index: number) => void;
};

/** The places Today swipes through, in the order Places lists them. */
export const usePlacePages = (): PlacePages => {
  const places = useSavedPlacesStore((state) => state.places);
  const shownId = useSavedPlacesStore((state) => state.shownId);
  const show = useSavedPlacesStore((state) => state.show);
  const ids = [null, ...places.map(({ id }) => id)];
  return {
    ids,
    index: Math.max(0, ids.indexOf(shownId)),
    turnTo: (index) => {
      const id = ids[index];
      if (id !== undefined) show(id);
    },
  };
};
