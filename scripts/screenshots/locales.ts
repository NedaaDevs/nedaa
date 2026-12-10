import {
  SCREENSHOT_LOCALES,
  SCREENSHOT_THEMES,
  type ScreenshotLocale,
  type ScreenshotTheme,
} from "@/constants/Screenshot";
import { AppLocale } from "@/enums/app";
import { isRTLLocale } from "@/utils/locale";
import { PLATFORM, type Platform } from "./devices.ts";

export type Locale = ScreenshotLocale;
export type Theme = ScreenshotTheme;

/** Every locale the app ships; raw captures run in each. */
export const LOCALES: readonly Locale[] = SCREENSHOT_LOCALES;
export const THEMES: readonly Theme[] = SCREENSHOT_THEMES;

export const TEXT_DIRECTION = { LTR: "ltr", RTL: "rtl" } as const;
export type TextDirection = (typeof TEXT_DIRECTION)[keyof typeof TEXT_DIRECTION];

/** The direction the app lays a locale out in. */
export const textDirection = (locale: Locale): TextDirection =>
  isRTLLocale(locale) ? TEXT_DIRECTION.RTL : TEXT_DIRECTION.LTR;

// Locales with store caption copy. Each caption table is keyed by this list,
// so a locale added here does not compile until every table has its copy.
export const CAPTION_LOCALES = [AppLocale.EN, AppLocale.AR] as const satisfies readonly Locale[];
export type CaptionLocale = (typeof CAPTION_LOCALES)[number];

export const hasCaptions = (locale: Locale): locale is CaptionLocale =>
  (CAPTION_LOCALES as readonly Locale[]).includes(locale);

/** Splits locales into those with caption copy and those without. */
export const splitByCaptions = (
  locales: readonly Locale[]
): { captioned: CaptionLocale[]; uncaptioned: Locale[] } => ({
  captioned: locales.filter(hasCaptions),
  uncaptioned: locales.filter((locale) => !hasCaptions(locale)),
});

/** The store's folder for each locale that has captions. */
export const STORE_LOCALE_FOLDER: Record<Platform, Record<CaptionLocale, string>> = {
  [PLATFORM.IOS]: { [AppLocale.EN]: "en-US", [AppLocale.AR]: "ar-SA" },
  [PLATFORM.ANDROID]: { [AppLocale.EN]: "en-US", [AppLocale.AR]: "ar" },
};
