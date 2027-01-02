import { DUBAI_CITY } from "@/test-helpers/place";
import { UTC_DAY } from "@/test-helpers/prayerDay";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import type { SavedPlace } from "@/types/places";
import { savedPlaceOf } from "@/utils/places";

/** Dubai kept beside the user's own place. */
export const DUBAI_PLACE: SavedPlace = savedPlaceOf(DUBAI_CITY);

/** The UTC test day's instants, stored for Dubai. */
export const DUBAI_DAY: DayPrayerTimes = { ...UTC_DAY, timezone: DUBAI_CITY.timezone };

/** Puts `places` in the store, each with Dubai's test day; none empties it. */
export const keepPlaces = (...places: SavedPlace[]) =>
  useSavedPlacesStore.setState({
    places,
    times: Object.fromEntries(places.map(({ id }) => [id, { days: [DUBAI_DAY], failed: false }])),
    shownId: null,
  });
