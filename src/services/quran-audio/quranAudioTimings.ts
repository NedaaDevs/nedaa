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
  Number.isInteger(s[0]) &&
  s[0] > 0 &&
  Number.isFinite(s[1]) &&
  Number.isFinite(s[2]) &&
  s[1] >= 0 &&
  s[2] >= s[1];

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
// triples so malformed upstream data can't feed invalid positions into the timeline.
const parse = (raw: unknown): ParsedTimings => {
  const out: AyahSegmentMap = {};
  let usable = false;
  if (!raw || typeof raw !== "object") return { map: out, usable };
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const segs = Array.isArray(v) ? v : (v as { segments?: unknown })?.segments;
    if (!Array.isArray(segs)) continue;
    const timeline = segs.filter(isValidSegment).sort((a, b) => a[1] - b[1]);
    if (timeline.length === 0) continue;
    // A word index identifies ink on the page. The same ink can have several
    // occurrences, and their order is determined by the audio timestamps.
    if (isGapless(timeline)) {
      usable ||= !timeline.some((seg, i) => i > 0 && seg[0] <= timeline[i - 1][0]);
      continue;
    }
    usable = true;
    // Aligner tail repair: ~16% of ayahs end with a degenerate final segment (a
    // few-ms sliver at EOF after a >1s gap) because the aligner mis-bounds the
    // final madd word. Pull its start back to the previous segment's end so the
    // last word lights while it's actually recited; at worst it lights early.
    // A tiny final after a small gap is left alone — that's a legit short word.
    if (timeline.length >= 2) {
      const last = timeline[timeline.length - 1];
      const prev = timeline[timeline.length - 2];
      if (last[2] - last[1] < 200 && last[1] - prev[2] > 1000) {
        timeline[timeline.length - 1] = [last[0], prev[2], last[2]];
      }
    }
    out[k] = timeline;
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

export type WordOccurrence = { index: number; word: number };

const timelineFor = (recitationId: string, surah: number, ayah: number) =>
  cache.get(recitationId)?.[ayahKey(surah, ayah)];

// Upper bound on start time. The same boundary drives selection and wake-ups.
const firstStartAfter = (timeline: readonly WordSegment[], positionMs: number): number => {
  let lo = 0;
  let hi = timeline.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (timeline[mid][1] <= positionMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

// Hold the last started occurrence through a breath. A newer start also wins
// when the aligner gives two occurrences overlapping time ranges.
const occurrenceAt = (
  recitationId: string,
  surah: number,
  ayah: number,
  positionMs: number
): WordOccurrence | null => {
  const timeline = timelineFor(recitationId, surah, ayah);
  if (!timeline) return null;
  const index = firstStartAfter(timeline, positionMs) - 1;
  return index < 0 ? null : { index, word: timeline[index][0] };
};

const nextWordStartAfter = (
  recitationId: string,
  surah: number,
  ayah: number,
  positionMs: number
): number | null => {
  const timeline = timelineFor(recitationId, surah, ayah);
  return timeline ? (timeline[firstStartAfter(timeline, positionMs)]?.[1] ?? null) : null;
};

const wordAtOccurrenceIndex = (recitationId: string, surah: number, ayah: number, index: number) =>
  timelineFor(recitationId, surah, ayah)?.[index]?.[0];

const hasTimeline = (recitationId: string, surah: number, ayah: number): boolean =>
  timelineFor(recitationId, surah, ayah) !== undefined;

// Whether the recitation's timings map is loaded, so the reader can tell "still
// loading" (show nothing) from "loaded but this ayah has no words" (verse fallback).
const isLoaded = (recitationId: string): boolean => cache.has(recitationId);

export const quranAudioTimings = {
  load,
  occurrenceAt,
  nextWordStartAfter,
  wordAtOccurrenceIndex,
  hasTimeline,
  isLoaded,
};

// Exported for unit tests.
export const _parseTimings = (raw: unknown): AyahSegmentMap => parse(raw).map;
