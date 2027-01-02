import { getTranslatedCompassDirection } from "@/utils/compass";
import { LTR_ISOLATE } from "@/utils/digits";
import { formatNumberToLocale } from "@/utils/number";

/** A whole-degree figure, isolated left to right so Arabic keeps "244°". */
export const formatDegrees = (value: number): string =>
  `${LTR_ISOLATE.OPEN}${formatNumberToLocale(`${value}`)}°${LTR_ISOLATE.CLOSE}`;

/** The Qibla bearing in whole degrees, and as read with its compass point. */
export const qiblaBearingText = (
  bearing: number,
  t: (key: string) => string
): { degrees: number; text: string } => {
  const degrees = Math.round(bearing) % 360;
  return {
    degrees,
    text: `${formatDegrees(degrees)} ${getTranslatedCompassDirection(bearing, t)}`,
  };
};
