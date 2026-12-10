import { SCREENSHOT_PLACE, type ScreenshotPlace } from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import { SCREENSHOT_PLACES } from "@/screenshot-mode/places";
import { useLocationStore } from "@/stores/location";

// The last shot's look; a later seed with no arguments keeps it.
let last: { locale: AppLocale; at: ScreenshotPlace } = {
  locale: AppLocale.EN,
  at: SCREENSHOT_PLACE.MAKKAH,
};

// App start seeds with no arguments, maybe after the router seeded a shot.
/** Seeds a shot's location; with no arguments, the last shot's. */
export function seedScreenshotState(locale: AppLocale = last.locale, at = last.at) {
  // Work begun for the previous city must not write over this one.
  const moved = at !== last.at;
  last = { locale, at };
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
    isLocationPermissionGranted: true,
    isGettingLocation: false,
    lastKnownCoords: { latitude, longitude },
    // A manual city never reads the device position, which would open a system dialog.
    locationMode: LocationMode.MANUAL,
    ...(moved ? { placeRevision: useLocationStore.getState().placeRevision + 1 } : {}),
  });
}
