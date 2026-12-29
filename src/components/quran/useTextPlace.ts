import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { ViewInstance } from "react-native";

import { useQuranStore } from "@/stores/quran";
import { offsetAt, placeOf, type TextPlace } from "@/utils/textPlace";

// Pages above the place lay out over a few passes after a size change.
const SETTLE_MS = 1000;

type Measured = { getBoundingClientRect?: () => { top: number; bottom: number; height: number } };

const boxOf = (node: unknown) => (node as Measured | null)?.getBoundingClientRect?.() ?? null;

/**
 * Keeps the line at the view's top in place when the text size changes, and a
 * page asked for at the view's top while the text around it lays out.
 */
export const useTextPlace = ({
  view,
  content,
  scrollTo,
  layoutOf,
}: {
  view: RefObject<unknown>;
  content: RefObject<unknown>;
  scrollTo: (offset: number) => void;
  /** Where a list puts a page it is not drawing. */
  layoutOf?: (page: number) => { offset: number; length: number } | undefined;
}) => {
  const pages = useRef(new Map<number, ViewInstance>());
  const held = useRef<{ page: number; place: TextPlace } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const release = useCallback(() => {
    clearTimeout(timer.current);
    held.current = null;
  }, []);

  const holdPage = useCallback(
    (page: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(release, SETTLE_MS);
      held.current = { page, place: { share: 0, gap: 0 } };
    },
    [release]
  );

  // The store tells its listeners before the text lays out at the new size.
  useEffect(() => {
    const hold = () => {
      const top = boxOf(view.current)?.top;
      if (top === undefined) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(release, SETTLE_MS);
      if (held.current) return;
      const shown = [...pages.current]
        .map(([page, node]) => ({ page, box: boxOf(node) }))
        .filter(({ box }) => box !== null && box.bottom > top)
        .sort((a, b) => a.page - b.page)[0];
      if (shown?.box) held.current = { page: shown.page, place: placeOf(shown.box, top) };
    };
    const stop = useQuranStore.subscribe((now, before) => {
      if (now.fontSize !== before.fontSize) hold();
    });
    return () => {
      stop();
      release();
    };
  }, [view, release]);

  const pageRef = useCallback(
    (page: number) => (node: ViewInstance | null) => {
      if (node) pages.current.set(page, node);
      else pages.current.delete(page);
    },
    []
  );

  const onPageLayout = useCallback(() => {
    if (!held.current) return;
    const { page, place } = held.current;
    const box = boxOf(pages.current.get(page));
    const top = boxOf(view.current)?.top;
    const start = boxOf(content.current)?.top;
    if (top === undefined || start === undefined) return;
    const layout = box ? undefined : layoutOf?.(page);
    const at = layout ? { top: start + layout.offset, height: layout.length } : box;
    if (!at) return;
    const to = offsetAt({ place, page: at, content: start });
    if (Math.abs(to - (top - start)) >= 1) scrollTo(to);
  }, [view, content, scrollTo, layoutOf]);

  return { pageRef, onPageLayout, holdPage, release };
};
