import { createContext, useCallback, useState } from "react";

import { PAGE_INK } from "@/enums/quranReader";

/** A page's lowest last-line ink in window points, or that it scrolls. */
export type PageInk = { kind: typeof PAGE_INK.INK; y: number } | { kind: typeof PAGE_INK.SCROLLS };

export const inkAt = (y: number): PageInk => ({ kind: PAGE_INK.INK, y });
export const PAGE_SCROLLS: PageInk = { kind: PAGE_INK.SCROLLS };

const sameInk = (a: PageInk | undefined, b: PageInk) =>
  a?.kind === PAGE_INK.INK && b.kind === PAGE_INK.INK ? a.y === b.y : a?.kind === b.kind;

/** Records what a page reports; null forgets it. */
export type ReportInk = (page: number, ink: PageInk | null) => void;

/** Where engine pages report their ink, for the Hide ayahs row under it. */
export const PageInkContext = createContext<ReportInk | null>(null);

type Inks = Readonly<Record<number, PageInk>>;

/** The lowest ink across the pages in view: null until each has reported.
 *  Scrolls when a page in view scrolls, which then needs no ink. */
export const usePageInk = (shown: readonly number[]) => {
  const [inks, setInks] = useState<Inks>({});
  const report = useCallback<ReportInk>((page, ink) => {
    setInks((was) => {
      if (ink === null) {
        if (!(page in was)) return was;
        const next = { ...was };
        delete next[page];
        return next;
      }
      return sameInk(was[page], ink) ? was : { ...was, [page]: ink };
    });
  }, []);
  const found = shown.map((page) => inks[page]);
  const scrolls = found.some((ink) => ink?.kind === PAGE_INK.SCROLLS);
  const bottoms = found.flatMap((ink) => (ink?.kind === PAGE_INK.INK ? [ink.y] : []));
  const measured = !scrolls && bottoms.length > 0 && bottoms.length === shown.length;
  return { report, inkBottom: measured ? Math.max(...bottoms) : null, scrolls };
};
