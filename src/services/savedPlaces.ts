import { subDays } from "date-fns";

import { prayerTimesApi } from "@/api/prayerTimes.api";
import { PLACE_DAYS } from "@/constants/Places";
import { PrayerTimesDB } from "@/services/db";
import { PlacesDB } from "@/services/places-db";
import { syncWidgetPayloads } from "@/services/widgetPayloads";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import type { ManualLocation } from "@/types/location";
import type { SavedPlace } from "@/types/places";
import { AppLogger } from "@/utils/appLogger";
import { currentTime, dateToInt } from "@/utils/date";
import { errorText } from "@/utils/errorText";
import { missingMonths, placeDates, savedPlaceOf } from "@/utils/places";
import { singleFlight } from "@/utils/singleFlight";
import { waitForHydration } from "@/utils/storeHydration";

const log = AppLogger.create("prayertimes");
const LOG_TAG = "SavedPlaces";

const HYDRATION_TIMEOUT_MS = 5000;

/** Fetches the months a place lacks; true when new days were stored. */
const fetchMissing = async (
  { id, city }: SavedPlace,
  missing: { year: number; month: number }[]
): Promise<boolean> => {
  let stored = false;
  for (const { year, month } of missing) {
    const response = await prayerTimesApi.getForPlace({
      lat: city.latitude,
      lng: city.longitude,
      year,
      month,
    });
    if (!response.success) continue;
    await PlacesDB.storeDays(id, PrayerTimesDB.processPrayerTimesData(response.data));
    stored = true;
  }
  return stored;
};

/** Reads a place's days into the store, fetching the ones it lacks. */
const loadPlace = async (place: SavedPlace): Promise<boolean> => {
  const { setTimes, times } = useSavedPlacesStore.getState();
  if (times[place.id]?.failed) setTimes(place.id, null);
  try {
    const dates = placeDates(currentTime(), place.city.timezone);
    const read = () => PlacesDB.readDays(place.id, dates[0], dates[dates.length - 1]);
    const held = await read();
    if (held.length > 0) setTimes(place.id, { days: held, failed: false });
    const missing = missingMonths(dates, held);
    const fetched = missing.length > 0 && (await fetchMissing(place, missing));
    const days = fetched ? await read() : held;
    // Today's own day is what the screens cannot do without.
    const failed = !days.some((day) => day.date === dates[PLACE_DAYS.before]);
    setTimes(place.id, { days, failed });
    return fetched;
  } catch (error) {
    log.w(LOG_TAG, `loading a place failed: ${errorText(error)}`);
    setTimes(place.id, { days: [], failed: true });
    return false;
  }
};

/** One pass over every saved place; true when any got new days. */
const loadAll = singleFlight(async (): Promise<boolean> => {
  let hydrated = true;
  await waitForHydration(useSavedPlacesStore.persist, {
    timeoutMs: HYDRATION_TIMEOUT_MS,
    onTimeout: () => (hydrated = false),
  });
  if (!hydrated) return false;
  const { places } = useSavedPlacesStore.getState();
  try {
    await PlacesDB.keepOnly(
      places.map(({ id }) => id),
      // A zone can be a day behind this phone's, so one more day stays.
      dateToInt(subDays(currentTime(), PLACE_DAYS.before + 1))
    );
  } catch (error) {
    log.w(LOG_TAG, `cleanup failed: ${errorText(error)}`);
  }
  const fetched = await Promise.all(places.map(loadPlace));
  return fetched.some(Boolean);
});

/** Brings every saved place's times up to date; never rejects. */
export const refreshSavedPlaces = async (): Promise<void> => {
  if (await loadAll()) await syncWidgetPayloads();
};

/** Loads a place just added; the widgets list it even when its times failed. */
const afterAdd = async (): Promise<void> => {
  await loadAll();
  await syncWidgetPayloads();
};

/** Saves a city beside the user's own; false when the list is full. */
export const savePlace = (city: ManualLocation): boolean => {
  const saved = useSavedPlacesStore.getState().add(savedPlaceOf(city));
  if (saved) void afterAdd();
  return saved;
};

/** Removes a place; the returned call puts it back where it was. */
export const removePlace = (id: string): (() => void) => {
  const { places, remove, add } = useSavedPlacesStore.getState();
  const index = places.findIndex((place) => place.id === id);
  const place = places[index];
  remove(id);
  // Its days stay stored until the next refresh, so undoing needs no network.
  void syncWidgetPayloads();
  return () => {
    if (place && add(place, index)) void afterAdd();
  };
};
