import { TOTAL_PAGES } from "@/constants/Quran";
import { FINE_LIFT_PT, FINE_SPEED } from "@/constants/QuranEngine";
import { JUZ_START_PAGES } from "@/utils/juz";
import type { PageIndex } from "@/utils/mushafAddress";
import { pagesOfSpread, spreadOf } from "@/utils/readerSpread";

const SURAH_COUNT = 114;

const clampPage = (page: number): number => {
  "worklet";
  return Math.min(TOTAL_PAGES, Math.max(1, page));
};

/**
 * The page under the thumb, in fractions, after the finger moved from
 * `anchorX` to `x`. Page 1 sits at the right, so moving left goes forward.
 */
export const scrubbedPage = (
  anchorPage: number,
  anchorX: number,
  x: number,
  width: number,
  fine: boolean
): number => {
  "worklet";
  if (width <= 0) return anchorPage;
  const perPt = ((TOTAL_PAGES - 1) / width) * (fine ? FINE_SPEED : 1);
  return clampPage(anchorPage + (anchorX - x) * perPt);
};

/** A finger risen far enough above where it landed scrubs finely. */
export const isFineDrag = (startY: number, y: number): boolean => {
  "worklet";
  return startY - y >= FINE_LIFT_PT;
};

/** The thumb's offset from the track's left end; a page may be fractional. */
export const pageX = (page: number, width: number): number => {
  "worklet";
  return width * (1 - (page - 1) / (TOTAL_PAGES - 1));
};

/** The page a drag lands on: a whole page, or a spread's first page. */
export const landedPage = (page: number, spread: boolean): number => {
  const whole = clampPage(Math.round(page));
  return spread ? pagesOfSpread(spreadOf(whole))[0] : whole;
};

/** One page, or one spread, on; null past either end. */
export const stepPage = (page: number, by: number, spread: boolean): number | null => {
  const next = landedPage(page, spread) + by * (spread ? 2 : 1);
  return next >= 1 && next <= TOTAL_PAGES ? landedPage(next, spread) : null;
};

/** A turn past the next page, or the next spread, by the spreads it crosses. */
export const isJump = (from: number, to: number, spread: boolean): boolean =>
  spread ? Math.abs(spreadOf(to) - spreadOf(from)) > 1 : Math.abs(to - from) > 1;

// The next start page after `page`, or the last one before it.
const startStep = (starts: readonly number[], page: number, dir: number): number | null => {
  const found = dir > 0 ? starts.find((s) => s > page) : starts.findLast((s) => s < page);
  return found ?? null;
};

/**
 * The next juz's first page, or this juz's start; from a start, the one before.
 */
export const juzStep = (page: number, dir: number): number | null =>
  startStep(JUZ_START_PAGES, page, dir);

/**
 * The next surah's first page, or this surah's start; from a start, the one
 * before.
 */
export const surahStep = (index: PageIndex, page: number, dir: number): number | null => {
  const starts: number[] = [];
  for (let surah = 1; surah <= SURAH_COUNT; surah++) {
    const start = index.pageOf(surah, 1);
    if (start != null && start !== starts.at(-1)) starts.push(start);
  }
  return startStep(starts, page, dir);
};
