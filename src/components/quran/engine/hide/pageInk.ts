import { createContext, useCallback, useState } from "react";

/** What a page reports in place of ink when it scrolls under a kept strip. */
export const PAGE_SCROLLS = "scrolls";

type PageInk = number | typeof PAGE_SCROLLS;

/** Records a page's lowest last-line ink in window points; null forgets it. */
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
      return was[page] === ink ? was : { ...was, [page]: ink };
    });
  }, []);
  const found = shown.map((page) => inks[page]);
  const scrolls = found.includes(PAGE_SCROLLS);
  const bottoms = found.filter((ink): ink is number => typeof ink === "number");
  const measured = !scrolls && bottoms.length > 0 && bottoms.length === shown.length;
  return { report, inkBottom: measured ? Math.max(...bottoms) : null, scrolls };
};
