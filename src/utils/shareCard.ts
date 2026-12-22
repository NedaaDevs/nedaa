import type { RefObject } from "react";
import type { ViewInstance } from "react-native";
import { captureRef } from "react-native-view-shot";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import {
  FLOW_TYPE,
  HAFS_ADVANCE,
  SCRIM_CAP,
  SHARE_CONTRAST,
  SHARE_INK,
  SHARE_LOOKS,
  type ShareBox,
  type ShareCanvas,
  type SharePaint,
} from "@/constants/ShareCard";
import { toArabicDigits } from "@/constants/Quran";
import { QuranTheme, ShareLook, type QuranThemeType, type ShareLookType } from "@/enums/quran";
import { contrast, luminance, mix } from "@/utils/colourContrast";

interface ShareCardArgs {
  ref: RefObject<ViewInstance | null>;
  // Basename for the shared file, without extension.
  fileName: string;
  dialogTitle?: string;
}

// Captures a rendered view as a PNG and opens the OS share sheet. Copies the
// capture tmpfile to a named .png so the share sheet keeps "Save Image" and a
// meaningful attachment name. Returns false on capture/share failure or cancel;
// callers surface nothing (silent, matching the ayah share flow).
export const captureAndShare = async ({
  ref,
  fileName,
  dialogTitle,
}: ShareCardArgs): Promise<boolean> => {
  try {
    const uri = await captureRef(ref, { format: "png", quality: 1, result: "tmpfile" });
    const named = new File(Paths.cache, `${fileName}.png`);
    if (named.exists) named.delete();
    await new File(uri).copy(named);
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(named.uri, { mimeType: "image/png", dialogTitle });
    }
    return true;
  } catch {
    return false;
  }
};

export const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

/** The ayah, then its number: the Hafs face draws it as a medallion. */
export const verseWithMarker = (text: string, ayah: number) => `${text} ${toArabicDigits(ayah)}`;

const MARK = /\p{M}/u;

const wordWidth = (word: string, fontSize: number) => {
  const letters = [...word].filter((ch) => !MARK.test(ch)).length;
  return fontSize * (HAFS_ADVANCE.perLetter * letters + HAFS_ADVANCE.perWord);
};

/** Words laid into lines `width` wide; an over-wide word gets its own. */
export const wrapWords = (words: readonly string[], fontSize: number, width: number) => {
  const room = width / HAFS_ADVANCE.slack;
  const space = HAFS_ADVANCE.space * fontSize;
  const lines: string[][] = [];
  let line: string[] = [];
  let used = 0;
  for (const word of words) {
    const w = wordWidth(word, fontSize);
    if (line.length > 0 && used + space + w > room) {
      lines.push(line);
      line = [];
      used = 0;
    }
    used += (line.length > 0 ? space : 0) + w;
    line.push(word);
  }
  if (line.length > 0) lines.push(line);
  return lines;
};

export const blockHeight = (lines: number, fontSize: number) =>
  lines * fontSize * FLOW_TYPE.lineHeight;

export type FlowCard = { text: string; lines: number };
export type FlowFit = { fontSize: number; cards: FlowCard[] };

const cardOf = (lines: string[][]): FlowCard => ({
  text: lines.map((l) => l.join(" ")).join(" "),
  lines: lines.length,
});

/** Lines split into `count` runs whose lengths differ by one at most. */
const balance = (lines: string[][], count: number) => {
  const base = Math.floor(lines.length / count);
  const extra = lines.length % count;
  const runs: string[][][] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const size = base + (i < extra ? 1 : 0);
    runs.push(lines.slice(at, at + size));
    at += size;
  }
  return runs;
};

// The largest step that fits the box; at the floor, the verse fills several
// cards, broken between lines and balanced.
export const fitFlowingText = (text: string, box: ShareBox): FlowFit => {
  const words = wordsOf(text);
  for (let size: number = FLOW_TYPE.max; size > FLOW_TYPE.floor; size -= FLOW_TYPE.step) {
    const lines = wrapWords(words, size, box.w);
    if (blockHeight(lines.length, size) <= box.h) {
      return { fontSize: size, cards: [cardOf(lines)] };
    }
  }
  const size = FLOW_TYPE.floor;
  const lines = wrapWords(words, size, box.w);
  const perCard = Math.max(1, Math.floor(box.h / (size * FLOW_TYPE.lineHeight)));
  const count = Math.ceil(lines.length / perCard);
  return { fontSize: size, cards: balance(lines, count).map(cardOf) };
};

/** The colour a paint shows `at`, a fraction down its line. */
const colourAt = (stops: { offset: number; color: string }[], at: number) => {
  const after = stops.findIndex((s) => s.offset >= at);
  if (after <= 0) return stops[after === 0 ? 0 : stops.length - 1].color;
  const a = stops[after - 1];
  const b = stops[after];
  return mix(a.color, b.color, (at - a.offset) / (b.offset - a.offset));
};

const SAMPLE_STEPS = 4;

// The colours a paint shows between `from` and `to` (fractions of the height).
// A slanted gradient is read whole, since its band crosses every stop.
export const paintSamples = (paint: SharePaint, from: number, to: number): string[] => {
  if (paint.kind === "solid") return [paint.color];
  const [lo, hi] = paint.angle === 180 ? [from, to] : [0, 1];
  const points = [
    ...Array.from({ length: SAMPLE_STEPS + 1 }, (_, i) => lo + ((hi - lo) * i) / SAMPLE_STEPS),
    ...paint.stops.map((s) => s.offset).filter((o) => o > lo && o < hi),
  ];
  return [...new Set(points.map((p) => colourAt(paint.stops, p)))];
};

export type Scrim = { color: string; alpha: number };
export type SolvedInk = { ink: string; scrim: Scrim | null; ratio: number };

const worstRatio = (ink: string, samples: readonly string[], scrim: Scrim | null) =>
  Math.min(...samples.map((s) => contrast(ink, scrim ? mix(s, scrim.color, scrim.alpha) : s)));

// The ink that reads best on the worst sample, then the lightest scrim, in
// hundredths, that brings it to `target`.
export const solveInk = (
  samples: readonly string[],
  { ink, target }: { ink?: string; target: number }
): SolvedInk => {
  const chosen =
    ink ??
    (worstRatio(SHARE_INK.light, samples, null) >= worstRatio(SHARE_INK.dark, samples, null)
      ? SHARE_INK.light
      : SHARE_INK.dark);
  const color = luminance(chosen) > 0.5 ? "#000000" : "#FFFFFF";
  let scrim: Scrim | null = null;
  for (let step = 1; worstRatio(chosen, samples, scrim) < target; step++) {
    const alpha = step / 100;
    if (alpha > SCRIM_CAP) break;
    scrim = { color, alpha };
  }
  return { ink: chosen, scrim, ratio: worstRatio(chosen, samples, scrim) };
};

export type CardInk = {
  verse: string;
  reference: string;
  scrim: Scrim | null;
  verseRatio: number;
  referenceRatio: number;
  /** Every colour the text sits on, verse and foot together. */
  samples: string[];
};

/** Where the verse block sits, in pixels from the top. */
export const verseBand = (canvas: ShareCanvas, fontSize: number, lines: number) => {
  const height = blockHeight(lines, fontSize);
  const top = canvas.box.y + (canvas.box.h - height) / 2;
  return { top, bottom: top + height };
};

/** How far each step moves a quiet colour toward the ink. */
const QUIET_STEP = 0.05;

/**
 * A quiet colour made just dark (or light) enough to read on its ground: it
 * moves toward `ink` one step at a time until it meets the reference target.
 */
export const quietInk = (quiet: string, ink: string, ground: string) => {
  const steps = Math.round(1 / QUIET_STEP);
  for (let step = 0; step <= steps; step++) {
    const tried = step === 0 ? quiet : mix(quiet, ink, step * QUIET_STEP);
    if (contrast(tried, ground) >= SHARE_CONTRAST.reference) return tried;
  }
  return ink;
};

/** A look's inks for a card of text at a fitted size. */
export const cardInk = (
  look: ShareLookType,
  canvas: ShareCanvas,
  fontSize: number,
  lines: number
) => inkOverBand(look, canvas, verseBand(canvas, fontSize, lines));

// A look's inks for a verse block that runs from `top` to `bottom`, in image
// pixels. The verse and the foot are measured together, since one scrim runs
// under both.
export const inkOverBand = (
  look: ShareLookType,
  canvas: ShareCanvas,
  band: { top: number; bottom: number }
): CardInk => {
  const spec = SHARE_LOOKS[look];
  const { h, foot } = canvas;
  const footSamples = paintSamples(
    spec.paint,
    (h - foot.bottom - foot.logo) / h,
    (h - foot.bottom) / h
  );
  const samples = [
    ...new Set([...paintSamples(spec.paint, band.top / h, band.bottom / h), ...footSamples]),
  ];
  const verse = solveInk(samples, { ink: spec.ink, target: SHARE_CONTRAST.verse });
  const own = spec.reference;
  const reference =
    own && worstRatio(own, footSamples, verse.scrim) >= SHARE_CONTRAST.reference ? own : verse.ink;
  return {
    verse: verse.ink,
    reference,
    scrim: verse.scrim,
    verseRatio: verse.ratio,
    referenceRatio: worstRatio(reference, footSamples, verse.scrim),
    samples,
  };
};

const LOOK_FOR_THEME: Record<QuranThemeType, ShareLookType> = {
  [QuranTheme.SEPIA]: ShareLook.CREAM,
  [QuranTheme.NEDAA_LIGHT]: ShareLook.CREAM,
  [QuranTheme.LIGHT]: ShareLook.WHITE,
  [QuranTheme.DARK]: ShareLook.NIGHT_PAPER,
  [QuranTheme.NEDAA_DARK]: ShareLook.NIGHT_PAPER,
};

/** The reader's own paper. */
export const defaultShareLook = (theme: QuranThemeType) => LOOK_FOR_THEME[theme];

const digitsFor = (n: number, arabicScript: boolean) =>
  arabicScript ? toArabicDigits(n) : String(n);

/** The reference line's values, in the Mushaf's digits for Arabic script. */
export const shareReferenceParams = ({
  surahName,
  surah,
  ayah,
  arabicScript,
}: {
  surahName: string;
  surah: number;
  ayah: number;
  arabicScript: boolean;
}) => ({
  surah: surahName,
  number: digitsFor(surah, arabicScript),
  ayah: digitsFor(ayah, arabicScript),
});

/** The reference line's values for a run of ayahs, as shareReferenceParams writes one. */
export const shareRunParams = ({
  surahName,
  surah,
  from,
  to,
  arabicScript,
}: {
  surahName: string;
  surah: number;
  from: number;
  to: number;
  arabicScript: boolean;
}) => ({
  surah: surahName,
  number: digitsFor(surah, arabicScript),
  from: digitsFor(from, arabicScript),
  to: digitsFor(to, arabicScript),
  count: to - from + 1,
});

/** Keeps Arabic digits on both sides of a slash in right-to-left order. */
const RIGHT_TO_LEFT_MARK = "\u200F";

/** A card's place among the cards, such as "1/2". */
export const shareCounter = (index: number, total: number, arabicScript: boolean) => {
  const slash = arabicScript ? `${RIGHT_TO_LEFT_MARK}/` : "/";
  return `${digitsFor(index + 1, arabicScript)}${slash}${digitsFor(total, arabicScript)}`;
};
