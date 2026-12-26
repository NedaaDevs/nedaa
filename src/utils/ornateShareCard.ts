import type { AyahsIn } from "@/services/quran-audio/repeatPlan";
import { BAND_ART } from "@/utils/engineDress";
import type { PageIndex } from "@/utils/mushafAddress";

/** The longest run of ayahs one share carries. */
export const SHARE_RUN_MAX = 10;

/** The printed line's height on the card, in image pixels. */
export const ORNATE_LINE = { max: 200, floor: 84, step: 2 } as const;

/** The last ayah a run from `from` may end on: a run never leaves its surah. */
export const runEndMax = (surah: number, from: number, ayahsIn: AyahsIn | null) =>
  Math.max(from, Math.min(ayahsIn?.(surah) ?? from, from + SHARE_RUN_MAX - 1));

/** The pages that print a run, in order; null when the index lacks one of its ayahs. */
export const runPages = (
  index: PageIndex,
  surah: number,
  from: number,
  to: number
): number[] | null => {
  const pages = new Set<number>();
  for (let ayah = from; ayah <= to; ayah++) {
    const page = index.pageOf(surah, ayah);
    if (page === null) return null;
    pages.add(page);
  }
  return [...pages];
};

/** The part of a header the clip reads: its surah and its box, in view units. */
type HeaderBox = { surah: number; x0: number; y0: number; x1: number; y1: number };

/** A box on a page, every side a share of the page's width. */
export type BandClip = { left: number; top: number; width: number; height: number };

/** Where a surah's band is drawn on its opening page. */
export const bandClip = (
  headers: readonly HeaderBox[],
  surah: number,
  pageWidth: number
): BandClip | null => {
  const header = headers.find((h) => h.surah === surah);
  if (!header || pageWidth <= 0 || header.y1 <= header.y0) return null;
  const { page, side, reach } = BAND_ART;
  return {
    left: (header.x0 + header.x1) / 2 / pageWidth - side / page,
    top: (header.y0 + header.y1) / 2 / pageWidth - reach / page,
    width: (2 * side) / page,
    height: (2 * reach) / page,
  };
};

/** The page's width and offset that put its band in a window `width` wide. */
export const placeBand = (clip: BandClip, width: number) => {
  const pageWidth = width / clip.width;
  return {
    pageWidth,
    left: -clip.left * pageWidth,
    top: -clip.top * pageWidth,
    width,
    height: clip.height * pageWidth,
  };
};

/**
 * The line height to lay a passage out at next, or null when this one stands: the
 * passage fits its room, or the line is at the floor and it takes more cards.
 * A passage's height grows with the square of its line height, since a taller line
 * also holds fewer words.
 */
export const nextLineHeight = (line: number, height: number, room: number): number | null => {
  const { floor, step } = ORNATE_LINE;
  if (height <= room || line <= floor) return null;
  const guess = Math.floor((line * Math.sqrt(room / height)) / step) * step;
  return Math.max(floor, Math.min(line - step, guess));
};

type Row = { y0: number; y1: number };
/** The strip of a laid-out passage one card shows. */
export type RowSlice = { top: number; bottom: number };

/** A passage's rows, `height` tall in all, shared out evenly over the fewest cards that hold an even share. */
export const splitRows = (rows: readonly Row[], height: number, room: number): RowSlice[] => {
  if (rows.length === 0) return [];
  // Two rows part halfway between them, so neither card cuts into a row.
  const edge = (i: number) => {
    if (i === 0) return 0;
    if (i === rows.length) return height;
    return (rows[i - 1].y1 + rows[i].y0) / 2;
  };
  for (let count = 1; ; count++) {
    const slices = Array.from({ length: count }, (_, i) => ({
      top: edge(Math.ceil((i * rows.length) / count)),
      bottom: edge(Math.ceil(((i + 1) * rows.length) / count)),
    }));
    if (count === rows.length || slices.every((s) => s.bottom - s.top <= room)) return slices;
  }
};

/**
 * How many ayahs each card takes, for ayahs `rows` long: the fewest cards that
 * hold them, as even as they come. An ayah too long for a card has its own.
 */
export const groupAyahs = (rows: readonly number[], maxRows: number): number[] => {
  let best: { groups: number[]; unevenness: number } | null = null;
  // Each bit of `cuts` parts two neighbours; a run is short enough to try them all.
  for (let cuts = 0; cuts < 2 ** (rows.length - 1); cuts++) {
    const groups: number[] = [];
    let unevenness = 0;
    let count = 0;
    let sum = 0;
    let holds = true;
    rows.forEach((size, i) => {
      count++;
      sum += size;
      if (i < rows.length - 1 && !(cuts & (1 << i))) return;
      if (count > 1 && Math.ceil(sum) > maxRows) holds = false;
      groups.push(count);
      unevenness += sum ** 2;
      count = 0;
      sum = 0;
    });
    if (!holds) continue;
    const fewer = best === null || groups.length < best.groups.length;
    if (fewer || (groups.length === best?.groups.length && unevenness < best.unevenness))
      best = { groups, unevenness };
  }
  return best?.groups ?? [];
};

/** Ayahs laid out as one passage; its slices are null until it settles. */
export type RunPart = { from: number; to: number; slices: RowSlice[] | null };

/** A run on its way to a layout: its parts share one line height. */
export type RunLayout = {
  line: number;
  parts: RunPart[];
  /** The rows each ayah takes at the smallest line, once the run is parted. */
  rows: Readonly<Record<number, number>>;
};

/** A passage as the engine laid it out at `line`, in image pixels. */
type LaidPassage = {
  line: number;
  height: number;
  rows: readonly Row[];
  words: readonly { ayah: number; x0: number; x1: number }[];
};

export const startRun = (from: number, to: number): RunLayout => ({
  line: ORNATE_LINE.max,
  parts: [{ from, to, slices: null }],
  rows: {},
});

// Each ayah's rows: its share of the passage's rows, by the width of its words.
const rowsByAyah = ({ rows, words }: LaidPassage): Record<number, number> => {
  const widths: Record<number, number> = {};
  let total = 0;
  for (const { ayah, x0, x1 } of words) {
    widths[ayah] = (widths[ayah] ?? 0) + x1 - x0;
    total += x1 - x0;
  }
  return Object.fromEntries(
    Object.entries(widths).map(([ayah, width]) => [ayah, (width / total) * rows.length])
  );
};

// Lay every part out anew at `line`.
const relaid = (run: RunLayout, line: number, parts: readonly RunPart[]): RunLayout => ({
  ...run,
  line,
  parts: parts.map(({ from, to }) => ({ from, to, slices: null })),
});

/**
 * The run after one of its parts was laid out. The line shrinks until every
 * part fits its card. Where the smallest line is still too tall, the run parts
 * between ayahs and starts again at the largest; only an ayah too long for a
 * card of its own breaks inside, between its rows.
 */
export const advanceRun = (
  run: RunLayout,
  part: Pick<RunPart, "from" | "to">,
  laid: LaidPassage,
  room: number
): RunLayout => {
  const at = run.parts.findIndex(({ from, to }) => from === part.from && to === part.to);
  // A layout the run has already left behind.
  if (at < 0 || Math.abs(laid.line - run.line) > ORNATE_LINE.step / 4) return run;

  const line = nextLineHeight(run.line, laid.height, room);
  if (line !== null) return relaid(run, line, run.parts);

  if (laid.height > room && part.to > part.from) {
    const rows = { ...run.rows, ...rowsByAyah(laid) };
    const first = run.parts[0].from;
    const last = run.parts[run.parts.length - 1].to;
    const sizes = Array.from({ length: last - first + 1 }, (_, i) => rows[first + i] ?? 0);
    const maxRows = Math.floor(room / (laid.height / laid.rows.length));
    let from = first;
    const parts = groupAyahs(sizes, maxRows).map((count): RunPart => {
      const next = { from, to: from + count - 1, slices: null };
      from += count;
      return next;
    });
    return relaid({ ...run, rows }, ORNATE_LINE.max, parts);
  }

  const slices = splitRows(laid.rows, laid.height, room);
  return { ...run, parts: run.parts.map((p, i) => (i === at ? { ...p, slices } : p)) };
};

/** The ayahs one card shows. */
export type AyahSpan = { from: number; to: number };

/** One card of a run: the strip of the part it shows. */
export type RunCard = { part: RunPart; slice: RowSlice };

/** A run's cards in order; none until every part has settled. */
export const runCards = ({ parts }: RunLayout): RunCard[] =>
  parts.every(({ slices }) => slices)
    ? parts.flatMap((part) => (part.slices ?? []).map((slice) => ({ part, slice })))
    : [];
