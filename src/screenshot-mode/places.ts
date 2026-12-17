import { SCREENSHOT_PLACE, type ScreenshotPlace } from "@/constants/Screenshot";
import { COUNTRY_CODE } from "@/constants/aladhanMethods";
import { ASR_SCHOOL, PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { AppLocale } from "@/enums/app";
import type { AladhanMadhabId, AladhanMethodNameKey, MethodId } from "@/types/providers/aladhan";

type Names = { city: string; country: string };

/** The method and Asr school a place's times are fetched with. */
export type PlaceCalc = Readonly<{ method: MethodId; school: AladhanMadhabId }>;

/** The provider's method by its key, with Shafi'i Asr. */
const shafiBy = (key: AladhanMethodNameKey): PlaceCalc => {
  const method = PRAYER_TIME_PROVIDERS.ALADHAN.methods.find((entry) => entry.nameKey === key);
  if (!method) throw new Error(`no AlAdhan method named ${key}`);
  return { method: method.id, school: ASR_SCHOOL.SHAFI };
};

type PlaceData = Readonly<{
  latitude: number;
  longitude: number;
  timezone: string;
  countryCode: string;
  // A locale missing here shows the English names.
  names: Partial<Record<AppLocale, Names>> & Record<typeof AppLocale.EN, Names>;
  // The provider's own choice for the city, so a shot matches a fresh install.
  calc: PlaceCalc;
}>;

// The shots are set in Makkah or Madinah only.
export const SCREENSHOT_PLACES: Record<ScreenshotPlace, PlaceData> = {
  [SCREENSHOT_PLACE.MAKKAH]: {
    latitude: 21.4225,
    longitude: 39.8262,
    timezone: "Asia/Riyadh",
    countryCode: COUNTRY_CODE.SAUDI_ARABIA,
    calc: shafiBy("makkah"),
    names: {
      [AppLocale.EN]: { city: "Makkah", country: "Saudi Arabia" },
      [AppLocale.AR]: { city: "مكة المكرمة", country: "المملكة العربية السعودية" },
    },
  },
  // The point and names are the city's row in assets/db/cities-seed.db.
  [SCREENSHOT_PLACE.MADINAH]: {
    latitude: 24.46861,
    longitude: 39.61417,
    timezone: "Asia/Riyadh",
    countryCode: COUNTRY_CODE.SAUDI_ARABIA,
    calc: shafiBy("makkah"),
    names: {
      [AppLocale.EN]: { city: "Madinah", country: "Saudi Arabia" },
      [AppLocale.AR]: { city: "المدينة", country: "المملكة العربية السعودية" },
      [AppLocale.UR]: { city: "مدینہ منورہ", country: "سعودی عرب" },
      [AppLocale.MS]: { city: "Madinah al-Munawwarah", country: "Arab Saudi" },
    },
  },
};

/** The place a preset names, or Makkah. */
export const placeOfPreset = (payload: unknown): ScreenshotPlace => {
  const place = (payload as { place?: unknown } | null)?.place;
  const known = Object.values(SCREENSHOT_PLACE).find((value) => value === place);
  return known ?? SCREENSHOT_PLACE.MAKKAH;
};
