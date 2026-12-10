import { TOTAL_PAGES } from "@/constants/Quran";

// The pages kept mounted: the current one and its neighbours.
export const mountedPages = (current: number, total = TOTAL_PAGES): number[] => {
  const page = Math.min(Math.max(current, 1), total);
  const pages: number[] = [];
  for (let p = Math.max(page - 1, 1); p <= Math.min(page + 1, total); p++) pages.push(p);
  return pages;
};
