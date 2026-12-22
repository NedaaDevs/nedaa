import type { Division, Line, PageApi, QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { useEffect, useEffectEvent, useState, type RefObject } from "react";

import PageNumber from "@/components/quran/PageNumber";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import { EngineDivision, isEngineDivision } from "@/enums/quranReader";
import type { PageSide } from "@/enums/quranReader";
import { outerSideOf } from "@/utils/enginePageBox";

type PageFacts = { rub: number | null; lowestInk: number | null };
// The facts and the page they were read for.
type ReadFacts = PageFacts & { page: number | null };

// The rub a page opens, and the lowest ink of its last line in view px.
const readPageFacts = async (api: Pick<PageApi, "divisions" | "lines" | "wordBoundsView">) => {
  const divisions: Division[] = await api.divisions();
  const rub =
    divisions.find((d) => isEngineDivision(d.division, EngineDivision.RUBU_AL_HIZB))?.number ??
    null;
  const lines: Line[] = await api.lines();
  const last = [...lines].reverse().find((l) => !l.isHeader && l.nWords > 0);
  if (!last) return { rub, lowestInk: null };
  const words = Array.from({ length: last.nWords }, (_, i) => last.firstWord + i);
  const boxes = await Promise.all(words.map((w) => api.wordBoundsView(w)));
  const bottoms = boxes.flatMap((b) => (b ? [b.y1] : []));
  return { rub, lowestInk: bottoms.length ? Math.max(...bottoms) : null };
};

type EnginePageHolderProps = {
  viewRef: RefObject<QvpPageViewHandle | null>;
  page: number;
  // The page view's height, and the page whose facts the engine has loaded.
  viewHeight: number;
  // The page's zoom: word bounds come in the view's current geometry.
  zoom: number;
  loadedPage: number | null;
  // How many times the engine has loaded a page into the view.
  loads: number;
  version: MushafVersion;
  quranTheme: QuranThemeType;
  side: PageSide;
  // Hears the last line's lowest ink in view px after each read.
  onLowestInk?: (lowestInk: number | null) => void;
  bottomInset?: number;
  // Room the page keeps above that inset for the hizb plaque.
  plaqueBand?: number;
};

// The page-number cartouche and hizb plaque under an engine page. The
// plaque rises into the space the page leaves under its last line.
const EnginePageHolder = ({
  viewRef,
  page,
  viewHeight,
  zoom,
  loadedPage,
  loads,
  version,
  quranTheme,
  side,
  onLowestInk,
  bottomInset,
  plaqueBand,
}: EnginePageHolderProps) => {
  const [facts, setFacts] = useState<ReadFacts>({ rub: null, lowestInk: null, page: null });
  const read = useEffectEvent((next: PageFacts) => {
    setFacts({ ...next, page });
    onLowestInk?.(next.lowestInk);
  });

  // Reads again after every load, the same page's included: a view mounted
  // again answers nothing until its own load.
  useEffect(() => {
    const api = viewRef.current;
    if (loadedPage !== page || !api) return;
    let live = true;
    readPageFacts(api)
      .then((next) => live && read(next))
      .catch(() => live && read({ rub: null, lowestInk: null }));
    return () => {
      live = false;
    };
  }, [viewRef, page, loadedPage, loads, viewHeight, zoom]);

  const clearance =
    facts.lowestInk !== null && viewHeight > 0 ? Math.max(0, viewHeight - facts.lowestInk) : null;

  return (
    <PageNumber
      page={page}
      quranTheme={quranTheme}
      version={version}
      rub={facts.rub}
      side={side}
      outer={outerSideOf(page)}
      // Whether a hizb sign takes the outer side is known once the page reads.
      holds={facts.page !== page}
      clearance={clearance}
      bottomInset={bottomInset}
      plaqueBand={plaqueBand}
    />
  );
};

export default EnginePageHolder;
