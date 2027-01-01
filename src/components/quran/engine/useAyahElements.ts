import { T, type PageApi, type QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { useEffect, useState, type RefObject } from "react";

import { EngineData } from "@/services/quran-engine/engineData";
import { AppLogger } from "@/utils/appLogger";
import { AYAH_ELEMENT_KIND, ayahElements, ayahWords, type AyahElement } from "@/utils/ayahElements";
import { ayahKey } from "@/utils/quranVerse";

const log = AppLogger.create("quran-engine");

// An element and the Quran text it speaks; empty for a surah's name.
export type SpokenElement = AyahElement & { text: string };

type ElementsApi = Pick<PageApi, "ayahs" | "surahHeadersView" | "text" | "wordBoundsView">;

// The page's elements in Mushaf order, each ayah with the words on this page.
const readElements = async (api: ElementsApi, page: number): Promise<SpokenElement[]> => {
  const [rows, headers] = await Promise.all([api.ayahs(), api.surahHeadersView()]);
  const placed = await Promise.all(
    ayahWords(rows).map(async ({ surah, ayah, words }) => ({
      surah,
      ayah,
      boxes: await Promise.all(words.map((w) => api.wordBoundsView(w))),
    }))
  );
  const elements = ayahElements(
    page,
    placed,
    headers.map(({ surah, x0, y0, x1, y1 }) => ({ surah, box: { x0, y0, x1, y1 } }))
  );
  const spoken = EngineData.spokenAyahs(page);
  const texts = await Promise.all(
    elements.map((e) =>
      e.kind === AYAH_ELEMENT_KIND.AYAH
        ? (spoken.get(ayahKey(e)) ?? api.text(T.ayah(e.surah, e.ayah)))
        : Promise.resolve("")
    )
  );
  return elements.map((e, i) => ({ ...e, text: texts[i] }));
};

// A screen reader's elements over a loaded page; none while it is off. They
// are read again on each load and whenever the view's size or zoom changes.
export const useAyahElements = ({
  viewRef,
  page,
  loadedPage,
  loads,
  width,
  height,
  zoom,
  enabled,
}: {
  viewRef: RefObject<QvpPageViewHandle | null>;
  page: number;
  loadedPage: number | null;
  loads: number;
  width: number;
  height: number;
  // The page's zoom: a page zoomed before the reader is on moves its ink.
  zoom: number;
  enabled: boolean;
}): SpokenElement[] => {
  const [elements, setElements] = useState<SpokenElement[]>([]);
  useEffect(() => {
    const api = viewRef.current;
    if (!enabled || loadedPage !== page || !api) {
      setElements([]);
      return;
    }
    let live = true;
    readElements(api, page)
      .then((next) => live && setElements(next))
      .catch((error: unknown) => {
        log.w("Elements", `No screen-reader elements on page ${page}: ${String(error)}`);
        if (live) setElements([]);
      });
    return () => {
      live = false;
    };
  }, [viewRef, page, loadedPage, loads, width, height, zoom, enabled]);
  return enabled ? elements : [];
};
