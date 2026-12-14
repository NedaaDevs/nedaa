import type { QvpPageViewHandle, StyleRule } from "@quran.ws/qvp-react-native";
import { useEffect, useState, type RefObject } from "react";

import { useTajweedColours } from "@/hooks/useTajweedColours";
import { EngineData } from "@/services/quran-engine/engineData";
import { AppLogger } from "@/utils/appLogger";
import { tajweedPaletteFor, tajweedRules } from "@/utils/engineTajweed";
import type { EngineLook } from "@/utils/engineTheme";

const log = AppLogger.create("quran-engine");

type EngineTajweedInput = EngineLook & {
  page: number;
  viewRef: RefObject<QvpPageViewHandle | null>;
  // The page the view has loaded; rules wait for its words.
  loadedPage: number | null;
};

// The letter layer and the colour rules a page draws its tajweed with.
export const useEngineTajweed = ({
  page,
  viewRef,
  loadedPage,
  tone,
  scheme,
}: EngineTajweedInput) => {
  const { on } = useTajweedColours();
  const lettersUri = on ? EngineData.lettersUri(page) : undefined;
  const [rules, setRules] = useState<{ page: number; styles: StyleRule[] } | null>(null);

  useEffect(() => {
    const api = viewRef.current;
    if (!lettersUri || loadedPage !== page || !api) return;
    let live = true;
    const palette = tajweedPaletteFor({ tone, scheme });
    api
      .words()
      .then((words) => {
        if (!live) return;
        const index = new Map(words.map((w) => [w.wordKey, w.index]));
        const styles = tajweedRules({
          entries: EngineData.tajweedEntries(page),
          palette,
          findWord: (key) => index.get(key),
        });
        setRules({ page, styles });
      })
      .catch((error: unknown) =>
        log.w("Tajweed", `Words not read on page ${page}: ${String(error)}`)
      );
    return () => {
      live = false;
    };
  }, [lettersUri, loadedPage, page, viewRef, tone, scheme]);

  const styles = lettersUri && rules?.page === page ? rules.styles : undefined;
  return { lettersUri, styles };
};
