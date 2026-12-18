import { QuranManifestService } from "@/services/quran-manifest";
import { AppLogger } from "@/utils/appLogger";
import { getUserAgent } from "@/utils/userAgent";
import type { QuranRecitation, WordSegment, AyahSegmentMap } from "@/types/quran-audio";

const log = AppLogger.create("quran-timings");

const ayahKey = (surah: number, ayah: number): string => `${surah}:${ayah}`;

// Loaded per-recitation word segments, in memory for the session.
const cache = new Map<string, AyahSegmentMap>();
const inflight = new Map<string, Promise<AyahSegmentMap | null>>();

const isValidSegment = (s: unknown): s is WordSegment =>
  Array.isArray(s) &&
  s.length >= 3 &&
  typeof s[0] === "number" &&
  typeof s[1] === "number" &&
  typeof s[2] === "number";

// Whether every segment ends exactly where the next begins. The aligner behind
// most ayahs leaves gaps at the reciter's pauses; a gap-free ayah comes from a
// second aligner whose boundaries sit up to about a second off at those pauses,
// so the ayah keeps the verse mark instead of a word.
const isGapless = (segs: WordSegment[]): boolean =>
  segs.length >= 2 && segs.every((seg, i) => i === 0 || segs[i - 1][2] === seg[1]);

type ParsedTimings = {
  map: AyahSegmentMap;
  // Whether a segment is retained or a valid gapless ayah is omitted.
  usable: boolean;
};

// Accept the stripped artifact shape (`{"s:a": [[...]]}`) or the raw QUL shape
// (`{"s:a": { segments: [[...]] }}`), keeping only well-formed `[idx, start, end]`
// triples so malformed upstream data can't feed wrong comparisons into wordAt().
const parse = (raw: unknown): ParsedTimings => {
  const out: AyahSegmentMap = {};
  let usable = false;
  if (!raw || typeof raw !== "object") return { map: out, usable };
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const segs = Array.isArray(v) ? v : (v as { segments?: unknown })?.segments;
    if (!Array.isArray(segs)) continue;
    const valid = segs.filter(isValidSegment);
    // Keep well-formed triples whose word index strictly increases. A few ayahs
    // carry a backward index reset upstream (e.g. …11,12,13,11,12,13,14…); dropping
    // the reset segments stops wordAt() from jumping the highlight back mid-ayah —
    // the last good word simply holds through the bad span.
    const monotonic: WordSegment[] = [];
    let maxIndex = 0;
    for (const seg of valid) {
      if (seg[0] > maxIndex) {
        monotonic.push(seg);
        maxIndex = seg[0];
      }
    }
    if (isGapless(valid)) {
      usable ||= monotonic.length === valid.length;
      continue;
    }
    if (monotonic.length === 0) continue;
    usable = true;
    // Aligner tail repair: ~16% of ayahs end with a degenerate final segment (a
    // few-ms sliver at EOF after a >1s gap) because the aligner mis-bounds the
    // final madd word. Pull its start back to the previous segment's end so the
    // last word lights while it's actually recited; at worst it lights early.
    // A tiny final after a small gap is left alone — that's a legit short word.
    if (monotonic.length >= 2) {
      const last = monotonic[monotonic.length - 1];
      const prev = monotonic[monotonic.length - 2];
      if (last[2] - last[1] < 200 && last[1] - prev[2] > 1000) {
        monotonic[monotonic.length - 1] = [last[0], prev[2], last[2]];
      }
    }
    out[k] = monotonic;
  }
  return { map: out, usable };
};

// Fetch + cache a recitation's word-timing map. Null when the recitation ships no
// `timings` artifact or the fetch/parse fails (caller falls back to ayah-level
// highlight). An unusable response stays eligible for retry, so a bad
// deploy/captive-portal 200 can recover on a later attempt instead of poisoning the
// whole session.
const load = async (recitation: QuranRecitation): Promise<AyahSegmentMap | null> => {
  if (!recitation.timings) return null;
  const cached = cache.get(recitation.id);
  if (cached) return cached;
  const existing = inflight.get(recitation.id);
  if (existing) return existing;

  const p = (async (): Promise<AyahSegmentMap | null> => {
    try {
      const manifest = await QuranManifestService.fetchManifest();
      if (!manifest) return null;
      const url = `${manifest.baseUrl.replace(/\/$/, "")}/${recitation.timings!.url.replace(/^\//, "")}`;
      const res = await fetch(url, { headers: { "User-Agent": getUserAgent() } });
      if (!res.ok) {
        log.w("Timings", `fetch ${res.status} for ${recitation.id}`);
        return null;
      }
      const { map, usable } = parse(await res.json());
      if (!usable) {
        log.w("Timings", `empty/invalid timings for ${recitation.id} — not caching`);
        return null;
      }
      cache.set(recitation.id, map);
      log.i("Timings", `loaded ${Object.keys(map).length} ayah segments for ${recitation.id}`);
      return map;
    } catch (error) {
      log.w("Timings", `load failed for ${recitation.id}: ${(error as Error)?.message}`);
      return null;
    } finally {
      inflight.delete(recitation.id);
    }
  })();

  inflight.set(recitation.id, p);
  return p;
};

// The 1-based word index recited at `positionMs` within (surah, ayah), or null if
// timings aren't loaded or playback hasn't reached the first word. In a gap between
// words the previous word stays lit. Order-independent (picks the latest word whose
// start has passed) so an out-of-order segment can't truncate the search.
const wordAt = (
  recitationId: string,
  surah: number,
  ayah: number,
  positionMs: number
): number | null => {
  const segs = cache.get(recitationId)?.[ayahKey(surah, ayah)];
  if (!segs || segs.length === 0) return null;
  let bestWord: number | null = null;
  let bestStart = -1;
  for (const [wordIndex, start, end] of segs) {
    if (positionMs >= start && positionMs < end) return wordIndex; // inside this word
    if (start <= positionMs && start > bestStart) {
      bestStart = start;
      bestWord = wordIndex;
    }
  }
  return bestWord;
};

// The next word-start boundary after `positionMs` within (surah, ayah), or null
// when no later word begins (past the last word). Lets the read-along driver
// schedule a precise wake-up at the boundary instead of polling.
const nextWordStartAfter = (
  recitationId: string,
  surah: number,
  ayah: number,
  positionMs: number
): number | null => {
  const segs = cache.get(recitationId)?.[ayahKey(surah, ayah)];
  if (!segs || segs.length === 0) return null;
  let best: number | null = null;
  for (const [, start] of segs) {
    if (start > positionMs && (best === null || start < best)) best = start;
  }
  return best;
};

// The first word after `word` in (surah, ayah) whose start `positionMs` has
// passed, or null: a word the audio reached that the reader has not lit.
const startedWordAfter = (
  recitationId: string,
  surah: number,
  ayah: number,
  word: number,
  positionMs: number
): number | null => {
  const segs = cache.get(recitationId)?.[ayahKey(surah, ayah)];
  if (!segs) return null;
  let best: number | null = null;
  for (const [wordIndex, start] of segs) {
    if (wordIndex > word && start <= positionMs && (best === null || wordIndex < best)) {
      best = wordIndex;
    }
  }
  return best;
};

// Number of word segments the loaded timings hold for (surah, ayah); 0 when the
// recitation's timings aren't loaded or the ayah carries none. Used by the reader
// to detect a QUL-vs-mushaf word-count divergence and degrade to ayah highlight.
const ayahWordCount = (recitationId: string, surah: number, ayah: number): number =>
  cache.get(recitationId)?.[ayahKey(surah, ayah)]?.length ?? 0;

// Whether the recitation's timings map is loaded, so the reader can tell "still
// loading" (show nothing) from "loaded but this ayah has no words" (verse fallback).
const isLoaded = (recitationId: string): boolean => cache.has(recitationId);

export const quranAudioTimings = {
  load,
  wordAt,
  nextWordStartAfter,
  startedWordAfter,
  ayahWordCount,
  isLoaded,
};

// Exported for unit tests.
export const _parseTimings = (raw: unknown): AyahSegmentMap => parse(raw).map;
