import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";

import { LANDING_READY_CAP_MS, WORD_UNDER_FINGERS_CAP_MS } from "@/constants/QuranEngine";
import { useSteady } from "@/hooks/useSteady";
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

/** The page text size a pinch sets; null where a pinched size is not kept. */
export const PageTextSizeContext = createContext<PageTextSize | null>(null);

// The page and word under the latest fingers, and the word a new size opens on.
const createTouchHold = () => {
  let touched: number | null = null;
  // The reader's own page, which may be beside the touched one.
  let openPage: number | null = null;
  let strayed = false;
  let touches = 0;
  let found: TextAnchor | null = null;
  let anchor: TextAnchor | null = null;
  // Whether a new size still waits for the word, and the size that does.
  let finds = false;
  let waiting: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const give = () => {
    clearTimeout(timer);
    finds = false;
    const next = waiting;
    waiting = null;
    next?.();
  };
  return {
    touch: (
      page: number,
      finding: Promise<TextAnchor | null>,
      readerTop: () => Promise<number>,
      readerPage: number
    ) => {
      give();
      const touch = ++touches;
      touched = page;
      openPage = readerPage;
      strayed = false;
      found = null;
      anchor = null;
      finds = true;
      void Promise.all([finding, readerTop()]).then(([word, top]) => {
        if (touch !== touches) return;
        found = word && { ...word, y: word.y - top };
        give();
      });
    },
    // The view of a new size takes its word once, as it opens; the last size
    // of a quick pinch is the one given.
    onceFound: (size: () => void) => {
      if (!finds) return size();
      if (!waiting) timer = setTimeout(give, WORD_UNDER_FINGERS_CAP_MS);
      waiting = size;
    },
    isTouched: (page: number) => page === touched,
    // A turn made while the word is looked for, other than to the touched page.
    turnTo: (readerPage: number) => {
      if (!finds || readerPage === openPage) return;
      if (readerPage !== touched) strayed = true;
      openPage = readerPage;
    },
    // Whether the reader has turned away since the fingers landed.
    hasStrayed: (readerPage: number) =>
      strayed || (readerPage !== touched && readerPage !== openPage),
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
  readerPage: number,
  onStep: (page: number, step: number) => void,
  // Where the reader starts in the window; the views place a word from there.
  readerTop: () => Promise<number>
): PageTextSize => {
  const [held] = useState(createTouchHold);
  const { touch: holdTouch, isTouched, turnTo, hasStrayed, onceFound, hold } = held;
  const { anchorOn, dropAnchor } = held;
  const pageNow = useSteady(() => readerPage);
  useLayoutEffect(() => turnTo(readerPage), [turnTo, readerPage]);
  const touch = useCallback(
    (page: number, finding: Promise<TextAnchor | null>) =>
      holdTouch(page, finding, readerTop, pageNow()),
    [holdTouch, readerTop, pageNow]
  );
  const report = useCallback(
    (page: number, next: number) => {
      if (!isTouched(page)) return;
      onceFound(() => {
        // The size is kept, but the reader stays on the page they went to.
        const now = pageNow();
        if (hasStrayed(now)) return onStep(now, next);
        // A view's own report of the size it opened at is no new size.
        if (next !== step) hold();
        onStep(page, next);
      });
    },
    [isTouched, hasStrayed, pageNow, onceFound, hold, onStep, step]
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
