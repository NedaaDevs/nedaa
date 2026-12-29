import { TOTAL_PAGES } from "@/constants/Quran";

/** Measured heights by page; a page not in it takes the estimate. */
export type PageHeights = ReadonlyMap<number, number>;

/** Each page's top in one column of unequal pages, then the column's end. */
export const largeTops = (heights: PageHeights, estimate: number, bands: number): number[] => {
  const tops = [0];
  for (let page = 1; page <= TOTAL_PAGES; page++) {
    tops.push(tops[page - 1] + (heights.get(page) ?? estimate) + bands);
  }
  return tops;
};

// The engine's usual zoom at each step; a page may report its own.
const STEP_ZOOM = [1, 1.39, 1.8, 2.16] as const;
export const LARGEST_TEXT_STEP = STEP_ZOOM.length - 1;

/** Room above the first line, where a surah's frame reaches past its row. */
export const LARGE_TEXT_TOP = 24;

/** A saved step as one the engine has; anything else is the printed page. */
export const savedTextStep = (saved: unknown): number =>
  typeof saved === "number" ? Math.min(LARGEST_TEXT_STEP, Math.max(0, Math.floor(saved))) : 0;

/** How much taller a page's text grows at a step: wider letters wrap sooner too. */
export const textGrowth = (step: number) =>
  (STEP_ZOOM[Math.min(LARGEST_TEXT_STEP, Math.max(0, step))] ?? 1) ** 2;

/** A page's height at a step before the engine has laid it out. */
export const firstLargeHeight = (height: number, step: number) =>
  Math.ceil(height * textGrowth(step));

/** The page covering the most of the view, from each page's top; `tops` ends with the total. */
export const largePageInView = (tops: readonly number[], offset: number, view: number): number => {
  "worklet";
  const top = Math.max(0, offset);
  const bottom = top + Math.max(0, view);
  let low = 1;
  let high = tops.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (tops[mid] <= top) low = mid + 1;
    else high = mid;
  }
  let best = low;
  let most = -1;
  for (let page = low; page < tops.length && tops[page - 1] < bottom; page++) {
    const shown = Math.min(tops[page], bottom) - Math.max(tops[page - 1], top);
    if (shown > most) {
      best = page;
      most = shown;
    }
  }
  return best;
};
