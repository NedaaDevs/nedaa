// Enums
import { AppLocale } from "@/enums/app";

export const RTL_LOCALES: AppLocale[] = [AppLocale.AR, AppLocale.UR] as const;

/** The Language screen's rows, top to bottom, as the design lists them. */
export const LANGUAGE_ORDER = [
  AppLocale.AR,
  AppLocale.EN,
  AppLocale.UR,
  AppLocale.MS,
] as const satisfies readonly AppLocale[];
