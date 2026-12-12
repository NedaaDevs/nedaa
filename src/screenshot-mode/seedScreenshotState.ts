import { SCREENSHOT_PLACE, type ScreenshotPlace } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import { SCREENSHOT_PLACES } from "@/screenshot-mode/places";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";

// The last shot's place; a later seed with no arguments keeps it.
let last: { at: ScreenshotPlace } = { at: SCREENSHOT_PLACE.MAKKAH };

// Set on the first seed: names follow a language restored or set afterwards.
let followsLanguage = false;

// App start seeds with no arguments, maybe after the router seeded a shot.
/** Seeds a shot's location in `locale`, the app's language by default. */
export function seedScreenshotState(
  locale: AppLocale = useAppStore.getState().locale,
  at = last.at
) {
  if (!followsLanguage) {
    followsLanguage = true;
    useAppStore.subscribe(
      (state) => state.locale,
      (next) => seedScreenshotState(next)
    );
  }
  // Work begun for the previous city must not write over this one.
  const moved = at !== last.at;
  last = { at };
  const { latitude, longitude, timezone, countryCode, names } = SCREENSHOT_PLACES[at];
  const place = names[locale] ?? names[AppLocale.EN];
  useLocationStore.setState({
    locationDetails: {
      coords: {
        latitude,
        longitude,
        altitude: null,
        accuracy: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      },
      address: {
        city: place.city,
        country: place.country,
      },
      timezone,
      error: null,
      fix: null,
      countryCode,
      isLoading: false,
    },
    localizedLocation: {
      country: place.country,
      city: place.city,
    },
    // A locale missing from the place is drawn in English.
    localizedLocale: names[locale] ? locale : AppLocale.EN,
    isLocationPermissionGranted: true,
    isGettingLocation: false,
    lastKnownCoords: { latitude, longitude },
    // A manual city never reads the device position, which would open a system dialog.
    locationMode: LocationMode.MANUAL,
    ...(moved ? { placeRevision: useLocationStore.getState().placeRevision + 1 } : {}),
  });
}
