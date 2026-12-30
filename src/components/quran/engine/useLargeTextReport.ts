import type { QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { useEffect, useEffectEvent, type RefObject } from "react";

import { AppLogger } from "@/utils/appLogger";
import type { AyahRef } from "@/utils/mushafAddress";

const log = AppLogger.create("quran-engine");

export type PageLine = { top: number; bottom: number };

/** A word by its place in its ayah, from 1. */
export type PageWord = { ayah: AyahRef; index: number };

/** Tells where a word's line is on its page. */
export type SayLine = (page: number, line: PageLine, word: PageWord) => void;

type LineInputs = {
  viewRef: RefObject<QvpPageViewHandle | null>;
  page: number;
  ready: boolean;
  layoutKey: string;
  word: PageWord | null;
  onLine?: SayLine;
};

// Reports where a word's line is, and again as the page is laid out anew.
const useWordLine = ({ viewRef, page, ready, layoutKey, word, onLine }: LineInputs) => {
  const sayLine = useEffectEvent((line: PageLine, at: PageWord) => onLine?.(page, line, at));
  const wanted = onLine !== undefined;
  const surah = word?.ayah.surah;
  const ayah = word?.ayah.ayah;
  const index = word?.index;

  useEffect(() => {
    const api = viewRef.current;
    if (!wanted || !ready || !api || surah === undefined || ayah === undefined || !index) return;
    let live = true;
    const read = async () => {
      const at = await api.findWord(surah, ayah, index);
      const box = at === null || at < 0 ? null : await api.wordBoundsView(at);
      if (live && box) {
        sayLine({ top: box.y0, bottom: box.y1 }, { ayah: { surah, ayah }, index });
      }
    };
    read().catch((error: unknown) =>
      log.w("Large", `No line for ${surah}:${ayah} on page ${page}: ${String(error)}`)
    );
    return () => {
      live = false;
    };
  }, [viewRef, page, ready, layoutKey, wanted, surah, ayah, index]);
};

type Inputs = {
  viewRef: RefObject<QvpPageViewHandle | null>;
  page: number;
  // The page is loaded and drawn at the size asked for.
  ready: boolean;
  // Changes with the page's size on screen, so its rows are read again.
  layoutKey: string;
  // The recited word, counted from 1; an ayah alone names its first word.
  recited: PageWord | null;
  // The word the page opens on after a size change.
  anchor?: PageWord | null;
  onContentHeight?: (page: number, height: number) => void;
  onRecitedLine?: SayLine;
  onAnchorLine?: SayLine;
};

/** Reports a reflowed page's full height, and where its recited and anchor lines are. */
export const useLargeTextReport = ({
  viewRef,
  page,
  ready,
  layoutKey,
  recited,
  anchor = null,
  onContentHeight,
  onRecitedLine,
  onAnchorLine,
}: Inputs) => {
  const sayHeight = useEffectEvent((height: number) => onContentHeight?.(page, height));
  const measures = onContentHeight !== undefined;
  const at = { viewRef, page, ready, layoutKey };
  useWordLine({ ...at, word: recited, onLine: onRecitedLine });
  useWordLine({ ...at, word: anchor, onLine: onAnchorLine });

  useEffect(() => {
    const api = viewRef.current;
    if (!measures || !ready || !api) return;
    let live = true;
    api
      .currentLayout()
      .then((layout) => {
        if (live && layout && layout.contentH > 0) sayHeight(Math.ceil(layout.contentH));
      })
      .catch((error: unknown) => log.w("Large", `Page ${page} not measured: ${String(error)}`));
    return () => {
      live = false;
    };
  }, [viewRef, page, ready, layoutKey, measures]);
};
