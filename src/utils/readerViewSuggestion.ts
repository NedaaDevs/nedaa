import { OS_FONT_SCALE_OFFER_THRESHOLD } from "@/constants/TextSize";
import { TextSize, type TextSizeValue } from "@/enums/app";
import { ReaderView } from "@/enums/quranReader";

/** The phone text scale from which a reader is offered the Simple view. */
export const LARGE_FONT_SCALE = OS_FONT_SCALE_OFFER_THRESHOLD;

const LARGE_APP_TEXT: readonly TextSizeValue[] = [TextSize.XLARGE, TextSize.MAX];

export type ViewSigns = { fontScale: number; screenReader: boolean; appTextSize: TextSizeValue };

/** Large text on the phone or in the app. */
export const isLargeText = ({ fontScale, appTextSize }: Omit<ViewSigns, "screenReader">) =>
  fontScale >= LARGE_FONT_SCALE || LARGE_APP_TEXT.includes(appTextSize);

/** The chooser's first pick: Simple for large text or a screen reader. */
export const suggestReaderView = (signs: ViewSigns) =>
  isLargeText(signs) || signs.screenReader ? ReaderView.SIMPLE : ReaderView.FULL;
