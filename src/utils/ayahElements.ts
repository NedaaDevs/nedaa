// The screen reader's elements over an engine page: what each one is, where
// it sits in the view, and the Mushaf order they are read in.

export const AYAH_ELEMENT_KIND = {
  SURAH: "surah",
  BASMALAH: "basmalah",
  AYAH: "ayah",
} as const;
export type AyahElementKind = (typeof AYAH_ELEMENT_KIND)[keyof typeof AYAH_ELEMENT_KIND];

// A box in the page view's units, as the engine's `*View` queries give it.
export type ViewBox = { x0: number; y0: number; x1: number; y1: number };
export type Frame = { x: number; y: number; w: number; h: number };

export type AyahElement = {
  id: string;
  kind: AyahElementKind;
  surah: number;
  // The ayah, for an ayah element; 0 for a surah's name and basmalah.
  ayah: number;
  frame: Frame;
};

// One ayah's words on this page, in view units: the part on this page only.
export type PageAyah = { surah: number; ayah: number; boxes: readonly (ViewBox | null)[] };
export type PageHeader = { surah: number; box: ViewBox };

// One row of the engine's ayah list: an ayah has a row for each line it is on.
export type AyahRow = { surah: number; ayah: number; firstWord: number; nWords: number };
export type AyahWords = { surah: number; ayah: number; words: number[] };

/** Each ayah once, in the page's word order, with the words of all its rows. */
export const ayahWords = (rows: readonly AyahRow[]): AyahWords[] => {
  const out = new Map<string, AyahWords>();
  for (const { surah, ayah, firstWord, nWords } of [...rows].sort(
    (a, b) => a.firstWord - b.firstWord
  )) {
    const key = `${surah}:${ayah}`;
    const joined = out.get(key) ?? { surah, ayah, words: [] };
    joined.words.push(...Array.from({ length: nWords }, (_, i) => firstWord + i));
    out.set(key, joined);
  }
  return [...out.values()];
};

// Surahs whose page prints no basmalah line: Al-Fatiha's is its first ayah.
const NO_BASMALAH_LINE: ReadonlySet<number> = new Set([1, 9]);

// Each kind's place among one surah's elements.
const RANK: Record<AyahElementKind, number> = {
  [AYAH_ELEMENT_KIND.SURAH]: 0,
  [AYAH_ELEMENT_KIND.BASMALAH]: 1,
  [AYAH_ELEMENT_KIND.AYAH]: 2,
};

export const ayahElementId = (page: number, kind: AyahElementKind, surah: number, ayah = 0) =>
  `page-${page}-${kind}-${surah}-${ayah}`;

// The smallest frame holding every box; null when there is none.
export const unionFrame = (boxes: readonly (ViewBox | null)[]): Frame | null => {
  const real = boxes.filter((b): b is ViewBox => b !== null);
  if (!real.length) return null;
  const x0 = Math.min(...real.map((b) => b.x0));
  const y0 = Math.min(...real.map((b) => b.y0));
  const x1 = Math.max(...real.map((b) => b.x1));
  const y1 = Math.max(...real.map((b) => b.y1));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

// Two boxes sit on one line when their middles are within half the shorter.
const sameLine = (a: ViewBox, b: ViewBox) =>
  Math.abs(a.y0 + a.y1 - (b.y0 + b.y1)) / 2 <= Math.min(a.y1 - a.y0, b.y1 - b.y0) / 2;

/**
 * Each ayah's frame, over the lines it has to itself, so no two frames
 * overlap and their tops rise in Mushaf order. An ayah with no line of its
 * own is framed by its words on its first line.
 */
export const ayahFrames = (ayahs: readonly PageAyah[]): (Frame | null)[] => {
  const lines: ViewBox[] = [];
  const lineOf = (box: ViewBox) => {
    const at = lines.findIndex((line) => sameLine(line, box));
    if (at >= 0) return at;
    lines.push(box);
    return lines.length - 1;
  };
  const placed = ayahs.map(({ boxes }) =>
    boxes.filter((b): b is ViewBox => b !== null).map((box) => ({ box, line: lineOf(box) }))
  );
  const owners = new Map<number, Set<number>>();
  placed.forEach((words, i) =>
    words.forEach(({ line }) => owners.set(line, (owners.get(line) ?? new Set()).add(i)))
  );
  return placed.map((words, i) => {
    const own = words.filter(({ line }) => owners.get(line)?.size === 1);
    const first = words.filter(({ line }) => line === words[0]?.line);
    return unionFrame((own.length ? own : first).map(({ box }) => box));
  });
};

const frameOf = (box: ViewBox): Frame => ({
  x: box.x0,
  y: box.y0,
  w: box.x1 - box.x0,
  h: box.y1 - box.y0,
});

// A page's elements in Mushaf order: per surah its name, its basmalah, then
// its ayahs. The basmalah line sits under the name, as tall as the name's band.
export const ayahElements = (
  page: number,
  ayahs: readonly PageAyah[],
  headers: readonly PageHeader[]
): AyahElement[] => {
  const out: AyahElement[] = [];
  for (const { surah, box } of headers) {
    const frame = frameOf(box);
    out.push({
      id: ayahElementId(page, AYAH_ELEMENT_KIND.SURAH, surah),
      kind: AYAH_ELEMENT_KIND.SURAH,
      surah,
      ayah: 0,
      frame,
    });
    if (NO_BASMALAH_LINE.has(surah)) continue;
    out.push({
      id: ayahElementId(page, AYAH_ELEMENT_KIND.BASMALAH, surah),
      kind: AYAH_ELEMENT_KIND.BASMALAH,
      surah,
      ayah: 0,
      frame: { ...frame, y: frame.y + frame.h },
    });
  }
  const frames = ayahFrames(ayahs);
  for (const [i, { surah, ayah }] of ayahs.entries()) {
    const frame = frames[i];
    if (!frame) continue;
    out.push({
      id: ayahElementId(page, AYAH_ELEMENT_KIND.AYAH, surah, ayah),
      kind: AYAH_ELEMENT_KIND.AYAH,
      surah,
      ayah,
      frame,
    });
  }
  return out.sort((a, b) => a.surah - b.surah || RANK[a.kind] - RANK[b.kind] || a.ayah - b.ayah);
};
