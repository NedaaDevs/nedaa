import { ATHKAR_TEXT_VERSES } from "@/constants/AthkarData";
import { BASMALA, HISN_VERSES, isBasmalaBefore, spanVerse } from "@/constants/HisnVerses";
import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import type { QuranRef } from "@/types/quran";

/** Every verse the app quotes outside the reader, from each content source. */
export const contentVerseRefs = (): QuranRef[] => [
  ...Object.values(HISN_VERSES)
    .flat()
    .flatMap((span): QuranRef[] => {
      if (isBasmalaBefore(span)) return [BASMALA, span.verse];
      const verse = spanVerse(span);
      return verse ? [verse] : [];
    }),
  ...Object.values(ATHKAR_TEXT_VERSES),
  ...UMRAH_STAGES.flatMap((stage) => stage.steps).flatMap((step) =>
    step.dua?.verse ? [step.dua.verse] : []
  ),
];
