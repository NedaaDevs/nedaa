import { createContext, use, useCallback, useEffect, useMemo, useState } from "react";

import { LANDING_READY_CAP_MS } from "@/constants/QuranEngine";
import type { TextAnchor } from "@/utils/textAnchor";

export type PageTextSize = {
  // The engine's zoom step every page is held at; 0 is the printed page.
  step: number;
  // Told as fingers land on a page, with the word under them once it is found.
  touch: (page: number, finding: Promise<TextAnchor | null>) => void;
  // A page's report of its step; only the touched page's counts.
  report: (page: number, step: number) => void;
  // The word the view of a page opens on after a size change.
  anchorOn: (page: number) => TextAnchor | null;
  dropAnchor: () => void;
};

const HIDDEN = { opacity: 0 } as const;

/** The page text size a pinch sets; null where a pinch only magnifies. */
export const PageTextSizeContext = createContext<PageTextSize | null>(null);

// The page and word under the latest fingers, and the word a new size opens on.
const createTouchHold = () => {
  let touched: number | null = null;
  let touches = 0;
  let found: TextAnchor | null = null;
  let anchor: TextAnchor | null = null;
  return {
    touch: (
      page: number,
      finding: Promise<TextAnchor | null>,
      readerTop: () => Promise<number>
    ) => {
      const touch = ++touches;
      touched = page;
      found = null;
      anchor = null;
      void Promise.all([finding, readerTop()]).then(([word, top]) => {
        if (touch === touches) found = word && { ...word, y: word.y - top };
      });
    },
    isTouched: (page: number) => page === touched,
    // Each touch's word is given once.
    hold: () => {
      anchor = found ?? anchor;
      found = null;
    },
    anchorOn: (page: number) => (anchor?.page === page ? anchor : null),
    dropAnchor: () => {
      anchor = null;
    },
  };
};

/**
 * Takes the text size from the page under the fingers. The other pages report
 * each step as they reach it, which may be after the pinch has moved on.
 */
export const usePageTextSize = (
  step: number,
  onStep: (page: number, step: number) => void,
  // Where the reader starts in the window; the views place a word from there.
  readerTop: () => Promise<number>
): PageTextSize => {
  const [{ touch: holdTouch, isTouched, hold, anchorOn, dropAnchor }] = useState(createTouchHold);
  const touch = useCallback(
    (page: number, finding: Promise<TextAnchor | null>) => holdTouch(page, finding, readerTop),
    [holdTouch, readerTop]
  );
  const report = useCallback(
    (page: number, next: number) => {
      if (!isTouched(page)) return;
      // A view's own report of the size it opened at is no new size.
      if (next !== step) hold();
      onStep(page, next);
    },
    [isTouched, hold, onStep, step]
  );
  return useMemo(
    () => ({ step, touch, report, anchorOn, dropAnchor }),
    [step, touch, report, anchorOn, dropAnchor]
  );
};

/** The word a view opens on after a size change, until the view has placed it. */
export const useTextAnchor = (page: number) => {
  const size = use(PageTextSizeContext);
  const [anchor, setAnchor] = useState(() => size?.anchorOn(page) ?? null);
  const dropAnchor = size?.dropAnchor;
  // Taken once: a later turn back to the page opens it at its top.
  useEffect(() => {
    if (anchor) dropAnchor?.();
  }, [anchor, dropAnchor]);
  const release = useCallback(() => setAnchor(null), []);
  // A line that never comes leaves the page at its top.
  useEffect(() => {
    if (!anchor) return;
    const timer = setTimeout(release, LANDING_READY_CAP_MS);
    return () => clearTimeout(timer);
  }, [anchor, release]);
  // The style that keeps the page's top from showing before the word is placed.
  return { anchor, release, hidden: anchor ? HIDDEN : null };
};
