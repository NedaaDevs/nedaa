import { createContext, useCallback, useState } from "react";

/** Records a page's lowest last-line ink in window points; null forgets it. */
export type ReportInk = (page: number, bottom: number | null) => void;

/** Where engine pages report their ink, for the Hide ayahs row under it. */
export const PageInkContext = createContext<ReportInk | null>(null);

type Inks = Readonly<Record<number, number>>;

/** The lowest ink across the pages in view: null until each has reported. */
export const usePageInk = (shown: readonly number[]) => {
  const [inks, setInks] = useState<Inks>({});
  const report = useCallback<ReportInk>((page, bottom) => {
    setInks((was) => {
      if (bottom === null) {
        if (!(page in was)) return was;
        const next = { ...was };
        delete next[page];
        return next;
      }
      return was[page] === bottom ? was : { ...was, [page]: bottom };
    });
  }, []);
  const bottoms = shown.map((page) => inks[page]);
  const measured = bottoms.length > 0 && bottoms.every((bottom) => bottom !== undefined);
  return { report, inkBottom: measured ? Math.max(...bottoms) : null };
};
