import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useShallow } from "zustand/react/shallow";

import { knownPlaceName } from "@/constants/Location";
import { isArabicScript } from "@/constants/Fonts";
import { LANGUAGE_ORDER } from "@/constants/Locales";
import { AppLocale } from "@/enums/app";
import { useShownPlace } from "@/contexts/ShownPlaceContext";
import { LocationMode } from "@/enums/location";
import { useLocationStore } from "@/stores/location";
import type { ManualLocation, PlaceRecord } from "@/types/location";
import { hasNamesIn, resolveLocalizedName } from "@/utils/cities";

export type Place = {
  city: string | undefined;
  country: string | undefined;
  /** City and country together, or whichever of the two is known. */
  name: string | undefined;
};

/** What a place is named from, saved or kept as the previous place. */
type PlaceSource = Pick<
  PlaceRecord,
  "locationMode" | "manualLocation" | "localizedLocation" | "localizedLocale" | "address"
>;

/** The fields the place's name is drawn from, as the store holds them now. */
const currentSource = (
  state: Omit<PlaceSource, "address"> & { locationDetails: Pick<PlaceSource, "address"> }
): PlaceSource => ({
  locationMode: state.locationMode,
  manualLocation: state.manualLocation,
  localizedLocation: state.localizedLocation,
  localizedLocale: state.localizedLocale,
  address: state.locationDetails.address,
});

type Parts = { city?: string | null; country?: string | null };

const hasPart = ({ city, country }: Parts) =>
  Boolean(knownPlaceName(city) || knownPlaceName(country));

/**
 * A chosen city's names in the app's language: the list's, else the server's
 * answer in that language, else the list's English ones.
 */
const chosenCityParts = (city: ManualLocation, source: PlaceSource, language: string): Parts => {
  const answered = source.localizedLocale === language && hasPart(source.localizedLocation);
  if (answered && !hasNamesIn(city, language)) return source.localizedLocation;
  return {
    city: resolveLocalizedName(city.name, city.names, language),
    country: resolveLocalizedName(city.country.name, city.country.names, language),
  };
};

// Letters of the Arabic script, which Arabic and Urdu names are written in.
const ARABIC_SCRIPT = /\p{Script=Arabic}/u;

/**
 * The language whose joint goes between the names. A name not yet looked up
 * in the app's language keeps its own script's joint, so the comma matches
 * the words on either side of it.
 */
const jointLanguage = (city: string, country: string, language: string): string => {
  const appLocale = LANGUAGE_ORDER.find((locale) => locale === language);
  const arabicApp = appLocale !== undefined && isArabicScript(appLocale);
  if (ARABIC_SCRIPT.test(city + country)) return arabicApp ? language : AppLocale.AR;
  return arabicApp ? AppLocale.EN : language;
};

/** The place in the app's language; a device's falls back to its address. */
const placeOf = (source: PlaceSource, t: TFunction, language: string): Place => {
  const chosen = source.locationMode === LocationMode.MANUAL ? source.manualLocation : null;
  const parts: Parts = chosen
    ? chosenCityParts(chosen, source, language)
    : hasPart(source.localizedLocation)
      ? source.localizedLocation
      : (source.address ?? {});
  const city = knownPlaceName(parts.city);
  const country = knownPlaceName(parts.country);
  const name =
    city && country
      ? t("place.name", { city, country, lng: jointLanguage(city, country, language) })
      : city || country;
  return { city, country, name };
};

/** The place the last write set, whether or not its times landed. */
export const useNewestPlace = (): Place => {
  const { t, i18n } = useTranslation();
  const source = useLocationStore(useShallow(currentSource));
  return placeOf(source, t, i18n.language);
};

/** The place the stored times belong to, read outside React. */
export const storedPlace = (t: TFunction, language: string): Place => {
  const state = useLocationStore.getState();
  return placeOf(state.previousPlace ?? currentSource(state), t, language);
};

/** A chosen city's place, named in the app's language. */
const placeOfCity = (city: ManualLocation, t: TFunction, language: string): Place =>
  placeOf(
    {
      locationMode: LocationMode.MANUAL,
      manualLocation: city,
      localizedLocation: { city: "", country: "" },
      localizedLocale: null,
      address: null,
    },
    t,
    language
  );

/** The place the times on screen belong to, in the app's language. */
export const usePlace = (): Place => {
  const { t, i18n } = useTranslation();
  const shown = useShownPlace();
  // Set from a new point's write until its times are read back.
  const previous = useLocationStore((state) => state.previousPlace);
  const newest = useNewestPlace();
  if (shown) return placeOfCity(shown.city, t, i18n.language);
  return previous ? placeOf(previous, t, i18n.language) : newest;
};
