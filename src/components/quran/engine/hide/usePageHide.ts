import type { Mask, QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { use, useEffect, useEffectEvent, useState, type RefObject } from "react";

import { HideAyahsContext } from "@/components/quran/engine/hide/useHideAyahs";
import { AppLogger } from "@/utils/appLogger";
import type { EngineThemeColors } from "@/utils/engineTheme";
import { hiddenWordColor, hideMask, type PageWord } from "@/utils/hideAyahs";

const log = AppLogger.create("quran-engine");

// A page's words, its mask, and the tap that shows its next hidden word.
export const usePageHide = ({
  page,
  viewRef,
  loadedPage,
  loads,
  colors,
}: {
  page: number;
  viewRef: RefObject<QvpPageViewHandle | null>;
  loadedPage: number | null;
  loads: number;
  colors: EngineThemeColors;
}): { mask: Mask | null; nextWord?: () => void } => {
  const hide = use(HideAyahsContext);
  const hiding = hide?.hiding ?? false;
  const [words, setWords] = useState<readonly PageWord[] | null>(null);
  const report = useEffectEvent((list: readonly PageWord[]) => hide?.setWords(page, list));

  useEffect(() => {
    const api = viewRef.current;
    if (!hiding || loadedPage !== page || !api) return;
    let live = true;
    api
      .words()
      .then((found) => {
        if (!live) return;
        const list = found.map(({ index, surah, ayah, word }) => ({ index, surah, ayah, word }));
        setWords(list);
        report(list);
      })
      .catch((error: unknown) => log.w("Hide", `No words on page ${page}: ${String(error)}`));
    return () => {
      live = false;
    };
  }, [hiding, loadedPage, loads, page, viewRef]);

  const shape = hide && words ? hideMask(hide.state, words) : null;
  if (!shape || !hide) return { mask: null };
  return {
    mask: { ...shape, blockColor: hiddenWordColor(colors) },
    nextWord: hide.nextWord,
  };
};
