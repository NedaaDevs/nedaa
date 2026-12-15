import type { QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { useEffect, useState, type RefObject } from "react";

import { AppLogger } from "@/utils/appLogger";
import { pageLastWords, type PageLastWords } from "@/utils/recitationFollow";

const log = AppLogger.create("quran-engine");

type Inputs = {
  page: number;
  viewRef: RefObject<QvpPageViewHandle | null>;
  loadedPage: number | null;
  // Read once a word is to be marked on this page.
  wanted: boolean;
};

/** The last word of each ayah the loaded page prints; null until read. */
export const usePageLastWords = ({
  page,
  viewRef,
  loadedPage,
  wanted,
}: Inputs): PageLastWords | null => {
  const [read, setRead] = useState<{ page: number; lastWords: PageLastWords } | null>(null);
  const kept = read?.page === page ? read.lastWords : null;
  const reads = wanted && kept == null;

  useEffect(() => {
    const api = viewRef.current;
    if (!reads || loadedPage !== page || !api) return;
    let live = true;
    api
      .words()
      .then((words) => {
        if (live) setRead({ page, lastWords: pageLastWords(words) });
      })
      .catch((error: unknown) =>
        log.w("Words", `Word list not read on page ${page}: ${String(error)}`)
      );
    return () => {
      live = false;
    };
  }, [reads, loadedPage, page, viewRef]);

  return kept;
};
