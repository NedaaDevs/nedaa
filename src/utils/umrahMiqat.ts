import { MIQAT_POINTS } from "@/constants/UmrahMiqat";
import { AppLocale } from "@/enums/app";
import type { MiqatId, MiqatPoint } from "@/types/umrah";

/** The miqat saved as the person's, if one is. */
export const findMiqat = (id: MiqatId | null): MiqatPoint | undefined =>
  MIQAT_POINTS.find((point) => point.id === id);

/** A miqat's name in the app's language: Arabic in Arabic, English otherwise. */
export const miqatName = (miqat: MiqatPoint, locale: string): string =>
  locale === AppLocale.AR ? miqat.nameAr : miqat.nameEn;
