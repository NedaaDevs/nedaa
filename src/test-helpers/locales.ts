import { AppLocale } from "@/enums/app";
import { translatedOnly } from "@/localization/i18n/translatedOnly";
import ar from "@/localization/locales/ar.json";
import en from "@/localization/locales/en.json";
import ms from "@/localization/locales/ms.json";
import ur from "@/localization/locales/ur.json";

/** Each locale's bundle as the app loads it, keyed so a locale without one fails the build. */
export const LOCALE_BUNDLES: Record<AppLocale, Record<string, unknown>> = {
  [AppLocale.EN]: en,
  [AppLocale.AR]: ar,
  [AppLocale.MS]: translatedOnly(ms),
  [AppLocale.UR]: translatedOnly(ur),
};

/** Edited in the repo, so each one carries every key. */
export const HAND_WRITTEN_LOCALES = [
  AppLocale.EN,
  AppLocale.AR,
] as const satisfies readonly AppLocale[];

export type HandWrittenLocale = (typeof HAND_WRITTEN_LOCALES)[number];

const isHandWritten = (locale: AppLocale): locale is HandWrittenLocale =>
  HAND_WRITTEN_LOCALES.some((handWritten) => handWritten === locale);

/** Downloaded from Crowdin, which may not have a new key yet. */
export const CROWDIN_LOCALES = Object.values(AppLocale).filter((locale) => !isHandWritten(locale));

/** The keys a locale must hold: all of them when hand-written, else the ones Crowdin has translated. */
export const keysHeldBy = (locale: AppLocale, keys: readonly string[]): readonly string[] =>
  isHandWritten(locale) ? keys : keys.filter((key) => LOCALE_BUNDLES[locale][key] !== undefined);
