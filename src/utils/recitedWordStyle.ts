import { LAYER, type HighlightStyle } from "@quran.ws/qvp-react-native";

import { ENGINE_HIGHLIGHT_MODE, RECITED_WORD_INK } from "@/constants/QuranEngine";
import { RecitedWordLook } from "@/enums/quranReader";
import { toEngineColour } from "@/utils/engineColour";
import { enginePaperFor } from "@/utils/engineTajweed";
import type { EngineLook } from "@/utils/engineTheme";

/** How the page marks a recited word, and whether tajweed colours are drawn. */
export type RecitedWordMark = { look: RecitedWordLook; ink: string; tajweed: boolean };

// The coloured word's ink on the paper a page draws on.
export const recitedInkFor = (look: EngineLook): string => RECITED_WORD_INK[enginePaperFor(look)];

// A band in the wash, or a coloured word's ink; that ink keeps the band while
// tajweed colours are drawn, so it is not read as a rule.
export const recitationStyle = ({
  wash,
  ms,
  mark,
}: {
  wash: string;
  ms: number;
  mark?: RecitedWordMark;
}): HighlightStyle => {
  const band = toEngineColour(wash);
  if (mark?.look !== RecitedWordLook.COLOURED) {
    return { mode: ENGINE_HIGHLIGHT_MODE.BAND, band, layer: LAYER.HIGHLIGHT, transitionMs: ms };
  }
  const ink = toEngineColour(mark.ink);
  return mark.tajweed
    ? { mode: ENGINE_HIGHLIGHT_MODE.BOTH, ink, band, layer: LAYER.HIGHLIGHT, transitionMs: ms }
    : { mode: ENGINE_HIGHLIGHT_MODE.INK, ink, layer: LAYER.HIGHLIGHT, transitionMs: ms };
};
