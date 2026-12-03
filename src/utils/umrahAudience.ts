import { UMRAH_AUDIENCE_TEXT } from "@/constants/UmrahGuide";
import { UMRAH_AUDIENCE, type Gender } from "@/enums/umrah";
import type { AudienceKeys } from "@/types/umrah";

/** Whether men's lines show; with no choice yet, both do. */
export const showsMen = (audience: Gender | null): boolean => audience !== UMRAH_AUDIENCE.WOMAN;

/** Whether women's lines show; with no choice yet, both do. */
export const showsWomen = (audience: Gender | null): boolean => audience !== UMRAH_AUDIENCE.MAN;

/** The keys a step shows for the audience, in drawing order. */
export const audienceLines = (keys: Partial<AudienceKeys>, audience: Gender | null): string[] => {
  const men = showsMen(audience);
  const women = showsWomen(audience);
  if (men && women && keys.both) return [keys.both];
  return [men ? keys.men : undefined, women ? keys.women : undefined].filter(
    (key): key is string => key !== undefined
  );
};

/** The key naming who the guide is for, as the menu shows it. */
export const audienceValueKey = (audience: Gender | null): string | null =>
  audience === UMRAH_AUDIENCE.BOTH
    ? "umrah.audience.bothValue"
    : audience
      ? UMRAH_AUDIENCE_TEXT[audience].title
      : null;
