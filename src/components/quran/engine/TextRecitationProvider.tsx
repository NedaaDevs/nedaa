import { useMemo, type ReactNode } from "react";

import { useEngineRecitationWord } from "@/components/quran/engine/useEngineRecitationWord";
import { TextRecitationContext } from "@/components/quran/TextRecitationContext";
import { useRecitation } from "@/hooks/useRecitation";

type Props = { follows: boolean; children: ReactNode };

/** Gives the text pages the engine reader's recited ayah and word. */
export const TextRecitationProvider = ({ follows, children }: Props) => {
  const ayah = useRecitation();
  const word = useEngineRecitationWord();
  const surah = ayah?.surah ?? null;
  const number = ayah?.ayah ?? null;
  const recitation = useMemo(
    () => ({
      ayah: surah !== null && number !== null ? { surah, ayah: number } : null,
      word,
      follows,
    }),
    [surah, number, word, follows]
  );
  return <TextRecitationContext value={recitation}>{children}</TextRecitationContext>;
};
