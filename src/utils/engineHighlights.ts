import { LAYER, type Highlight as EngineHighlight } from "@quran.ws/qvp-react-native";

import { HIGHLIGHT_COLOR_ORDER, QURAN_THEME_COLORS, highlightTint } from "@/constants/Quran";
import { HighlightColor, type QuranThemeType } from "@/enums/quran";
import type { Highlight } from "@/stores/quranHighlights";
import type { AyahRef, PageIndex } from "@/utils/mushafAddress";
import {
  ENGINE_BAND,
  ENGINE_HIGHLIGHT_MODE,
  HIGHLIGHT_FIRST_COLOURS,
  LANDING_FADE_MS,
} from "@/constants/QuranEngine";
import { ayahKey } from "@/utils/quranVerse";
import { toEngineColour } from "@/utils/engineColour";

type PageHighlightInputs = {
  page: number;
  highlights: readonly Highlight[];
  selected: AyahRef | null;
  index: PageIndex;
  quranTheme: QuranThemeType;
};

const band = (id: string, ref: AyahRef, colour: string, layer: number): EngineHighlight => ({
  id,
  target: ayahKey(ref),
  style: { mode: ENGINE_HIGHLIGHT_MODE.BAND, band: toEngineColour(colour), layer },
});

// The bands an engine page draws. Ayahs are placed by the page index, never by
// a stored page: 2.x stored the older print's page for some ayahs.
export const pageHighlights = ({
  page,
  highlights,
  selected,
  index,
  quranTheme,
}: PageHighlightInputs): EngineHighlight[] => {
  const onPage = (ref: AyahRef): boolean => index.pageOf(ref.surah, ref.ayah) === page;
  const marked = highlights.filter(onPage);
  const wash = QURAN_THEME_COLORS[quranTheme].highlightColor;
  const bands = marked.map((h) =>
    band(
      `${ENGINE_BAND.HIGHLIGHT}-${ayahKey(h)}`,
      h,
      highlightTint(h.color, quranTheme),
      LAYER.HIGHLIGHT
    )
  );
  if (selected && onPage(selected))
    bands.push(band(ENGINE_BAND.SELECTION, selected, wash, LAYER.SELECTION));
  return bands;
};

// The mark on the ayah a jump landed on, if this page prints it; Reduce
// Motion shows and takes it away without a fade.
export const landingBand = ({
  landed,
  page,
  index,
  colour,
  still,
}: {
  landed: AyahRef | null;
  page: number;
  index: PageIndex;
  colour: string;
  still: boolean;
}): EngineHighlight | null =>
  landed && index.pageOf(landed.surah, landed.ayah) === page
    ? {
        id: ENGINE_BAND.LANDING,
        target: ayahKey(landed),
        style: {
          mode: ENGINE_HIGHLIGHT_MODE.BAND,
          band: toEngineColour(colour),
          layer: LAYER.SELECTION,
          transitionMs: still ? 0 : LANDING_FADE_MS,
        },
      }
    : null;

// Each colour some ayah carries, once.
export const usedHighlightColours = (highlights: readonly Highlight[]): HighlightColor[] => [
  ...new Set(highlights.map((h) => h.color)),
];

// The first four colours, then any other in use in the shipped order; `more`
// counts the colours left behind "+N".
export const visibleHighlightColours = (
  used: readonly HighlightColor[]
): { shown: HighlightColor[]; more: number } => {
  const shown = [
    ...HIGHLIGHT_FIRST_COLOURS,
    ...HIGHLIGHT_COLOR_ORDER.filter(
      (c) => used.includes(c) && !HIGHLIGHT_FIRST_COLOURS.includes(c)
    ),
  ];
  return { shown, more: HIGHLIGHT_COLOR_ORDER.length - shown.length };
};
