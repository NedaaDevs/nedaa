import { LTR_ISOLATE } from "@/utils/digits";
import { formatNumberToLocale } from "@/utils/number";

/** A whole-degree figure, isolated left to right so Arabic keeps "244°". */
export const formatDegrees = (value: number): string =>
  `${LTR_ISOLATE.OPEN}${formatNumberToLocale(`${value}`)}°${LTR_ISOLATE.CLOSE}`;
