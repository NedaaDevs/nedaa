import { TOTAL_PAGES } from "@/constants/Quran";
import { unionFrame, type PageHeader, type ViewBox } from "@/utils/ayahElements";
import {
  ENGINE_PAGE_ASPECT,
  ENGINE_PAGE_FOOTER,
  ENGINE_PAGE_HEADER,
  type EnginePageBox,
} from "@/utils/enginePageBox";
import type { AyahRef } from "@/utils/mushafAddress";

/**
 * The page covering the most of a continuous list's view, from the list's
 * offset, each page's slot height and the view's height. A tie goes to the
 * upper page.
 */
export const pageMostInView = (offset: number, slot: number, view: number): number => {
  "worklet";
  if (slot <= 0) return 1;
  const top = Math.max(0, offset);
  const bottom = top + Math.max(0, view);
  let best = Math.min(TOTAL_PAGES, Math.floor(top / slot) + 1);
  let most = -1;
  for (let page = best; page <= TOTAL_PAGES && (page - 1) * slot < bottom; page++) {
    const shown = Math.min(page * slot, bottom) - Math.max((page - 1) * slot, top);
    if (shown > most) {
      best = page;
      most = shown;
    }
  }
  return best;
};

export type ContinuousSlots = {
  // The page view between its header and page number.
  box: EnginePageBox;
  // One page's slot in the list: the view and both bands.
  length: number;
  // The list's height above the home indicator.
  room: number;
  // The list's offset with page 604's foot at the room's foot.
  endOffset: number;
};

// The list's slots in a frame whose last `foot` pt lie over the home
// indicator. A page that fits its slot lands with its number above it.
export const continuousSlots = (
  frame: { width: number; height: number },
  foot: number
): ContinuousSlots => {
  const room = frame.height - foot;
  const w = Math.floor(Math.min(frame.width, frame.height));
  const bands = ENGINE_PAGE_HEADER + ENGINE_PAGE_FOOTER;
  const h = Math.max(Math.ceil(w * ENGINE_PAGE_ASPECT), Math.floor(room) - bands);
  const length = h + bands;
  return { box: { w, h }, length, room, endOffset: TOTAL_PAGES * length - room };
};

// How far an ayah's first line sits below its page's first line, in view
// points; a surah's first ayah takes its name's line. Null before layout.
export const landingShift = ({
  ayah,
  ayahLine,
  firstLine,
  headers,
}: {
  ayah: AyahRef;
  // The ayah's words on its first line on this page.
  ayahLine: readonly (ViewBox | null)[];
  // The words of the page's first line.
  firstLine: readonly (ViewBox | null)[];
  headers: readonly PageHeader[];
}): number | null => {
  const name = ayah.ayah === 1 ? headers.find((h) => h.surah === ayah.surah) : undefined;
  const target = name ? name.box.y0 : unionFrame(ayahLine)?.y;
  const tops = headers.map((h) => h.box.y0);
  const first = unionFrame(firstLine);
  if (first) tops.push(first.y);
  if (target === undefined || !tops.length) return null;
  return Math.max(0, target - Math.min(...tops));
};

// The list offset that rests an ayah `shift` points below its page's top, up
// to the list's end.
export const ayahLandingOffset = (
  page: number,
  slot: number,
  endOffset: number,
  shift: number
): number => Math.min(endOffset, (page - 1) * slot + shift);
