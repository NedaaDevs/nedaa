import { SCREENSHOT_PLACE, type ScreenshotPlace } from "@/constants/Screenshot";
import { COUNTRY_CODE } from "@/constants/aladhanMethods";
import { AppLocale } from "@/enums/app";

type Names = { city: string; country: string };

type PlaceData = Readonly<{
  latitude: number;
  longitude: number;
  timezone: string;
  countryCode: string;
  // A locale missing here shows the English names.
  names: Partial<Record<AppLocale, Names>> & Record<typeof AppLocale.EN, Names>;
}>;

// Istanbul's point and names are its row in assets/db/cities-seed.db.
export const SCREENSHOT_PLACES: Record<ScreenshotPlace, PlaceData> = {
  [SCREENSHOT_PLACE.MAKKAH]: {
    latitude: 21.4225,
    longitude: 39.8262,
    timezone: "Asia/Riyadh",
    countryCode: COUNTRY_CODE.SAUDI_ARABIA,
    names: {
      [AppLocale.EN]: { city: "Makkah", country: "Saudi Arabia" },
      [AppLocale.AR]: { city: "مكة المكرمة", country: "المملكة العربية السعودية" },
    },
  },
  [SCREENSHOT_PLACE.ISTANBUL]: {
    latitude: 41.01384,
    longitude: 28.94966,
    timezone: "Europe/Istanbul",
    countryCode: "TR",
    names: {
      [AppLocale.EN]: { city: "Istanbul", country: "Turkey" },
      [AppLocale.AR]: { city: "اسطنبول", country: "تركيا" },
      [AppLocale.UR]: { city: "استنبول", country: "ترکی" },
      [AppLocale.MS]: { city: "Istanbul", country: "Turki" },
    },
  },
  [SCREENSHOT_PLACE.LONDON]: {
    latitude: 51.5072,
    longitude: -0.1276,
    timezone: "Europe/London",
    countryCode: "GB",
    names: { [AppLocale.EN]: { city: "London", country: "United Kingdom" } },
  },
  // The English names are the Malay ones too.
  [SCREENSHOT_PLACE.KUALA_LUMPUR]: {
    latitude: 3.139,
    longitude: 101.6869,
    timezone: "Asia/Kuala_Lumpur",
    countryCode: "MY",
    names: { [AppLocale.EN]: { city: "Kuala Lumpur", country: "Malaysia" } },
  },
  [SCREENSHOT_PLACE.KARACHI]: {
    latitude: 24.8607,
    longitude: 67.0011,
    timezone: "Asia/Karachi",
    countryCode: "PK",
    names: {
      [AppLocale.EN]: { city: "Karachi", country: "Pakistan" },
      [AppLocale.UR]: { city: "کراچی", country: "پاکستان" },
    },
  },
};

/** The place a preset names, or Makkah. */
export const placeOfPreset = (payload: unknown): ScreenshotPlace => {
  const place = (payload as { place?: unknown } | null)?.place;
  const known = Object.values(SCREENSHOT_PLACE).find((value) => value === place);
  return known ?? SCREENSHOT_PLACE.MAKKAH;
};
