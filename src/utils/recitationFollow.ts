import { LAYER, type Highlight as EngineHighlight } from "@quran.ws/qvp-react-native";

import { ENGINE_BAND, ENGINE_HIGHLIGHT_MODE, RECITATION_GLIDE_MS } from "@/constants/QuranEngine";
import type { AyahRef, PageIndex } from "@/utils/mushafAddress";
import { pagesOfSpread, spreadOf } from "@/utils/readerSpread";
import { ayahKey } from "@/utils/quranVerse";
import { toEngineColour } from "@/utils/engineColour";

type BandInputs = {
  playing: AyahRef | null;
  page: number;
  index: PageIndex;
  colour: string;
  // Reduce Motion: the band jumps to the next ayah.
  still: boolean;
};

// The band on the ayah being recited, drawn by the page that prints it.
// One id: a new ayah slides the same band along.
export const recitationBand = ({
  playing,
  page,
  index,
  colour,
  still,
}: BandInputs): EngineHighlight | null => {
  if (!playing || index.pageOf(playing.surah, playing.ayah) !== page) return null;
  return {
    id: ENGINE_BAND.RECITATION,
    target: ayahKey(playing),
    style: {
      mode: ENGINE_HIGHLIGHT_MODE.BAND,
      band: toEngineColour(colour),
      layer: LAYER.HIGHLIGHT,
      ms: still ? 0 : RECITATION_GLIDE_MS,
    },
  };
};

// The pages on screen: the page alone, or both pages of its spread.
export const shownPagesOf = (page: number, spread: boolean): number[] =>
  spread ? pagesOfSpread(spreadOf(page)) : [page];

// Where a play of the pages on screen starts: the first ayah of the page, or
// of a spread's right page, the earlier one. Null for a page the index lacks.
export const firstAyahShown = (index: PageIndex, page: number, spread: boolean) =>
  index.firstAyahOn(shownPagesOf(page, spread)[0]);

// The page to turn to so the recited ayah is on screen; null if it is.
export const followPageFor = ({
  playing,
  shown,
  index,
}: {
  playing: AyahRef | null;
  shown: readonly number[];
  index: PageIndex;
}): number | null => {
  if (!playing) return null;
  const page = index.pageOf(playing.surah, playing.ayah);
  return page == null || shown.includes(page) ? null : page;
};
