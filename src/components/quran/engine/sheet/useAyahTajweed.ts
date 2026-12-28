import { useMemo } from "react";

import { TOTAL_PAGES } from "@/constants/Quran";
import { useTajweedColours } from "@/hooks/useTajweedColours";
import { useReaderPage } from "@/hooks/useReaderPage";
import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { EngineData } from "@/services/quran-engine/engineData";
import { ayahTajweedSwatches, tajweedPaletteFor, type TajweedSwatch } from "@/utils/engineTajweed";
import { ayahKey } from "@/utils/quranVerse";

// The tajweed rules of an ayah, in the colours its page draws them; none
// while the page is drawn in one ink.
export const useAyahTajweed = (surah: number, ayah: number): TajweedSwatch[] => {
  const { on } = useTajweedColours();
  const { tone, scheme } = useReaderPage();
  return useMemo(() => {
    if (!on) return [];
    const page = getEnginePageIndex()?.pageOf(surah, ayah) ?? null;
    if (page === null) return [];
    // An ayah may run on to the next page; its words there carry entries too.
    const pages = page < TOTAL_PAGES ? [page, page + 1] : [page];
    const entries = pages.flatMap((p) => EngineData.tajweedEntries(p));
    return ayahTajweedSwatches(
      entries,
      ayahKey({ surah, ayah }),
      tajweedPaletteFor({ tone, scheme }),
      new Map(pages.flatMap((p) => [...EngineData.pageWords(p)]))
    );
  }, [on, surah, ayah, tone, scheme]);
};
