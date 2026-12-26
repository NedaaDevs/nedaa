import type { Dress, OrnamentKind, QvpOrnaments } from "@quran.ws/qvp-react-native";

import { EngineOrnamentKind } from "@/enums/quranReader";

export const MADINAH_KABIR = "mushaf-hafs-madinah-kabir";

const PAINTED_KINDS: readonly OrnamentKind[] = [
  EngineOrnamentKind.AYAH_MARK,
  EngineOrnamentKind.SURAH_HEADER,
];

// Every part of a style's ornaments of these kinds, in one ink.
const paintedParts = (
  set: QvpOrnaments,
  style: string,
  kinds: readonly OrnamentKind[],
  ink: string
): [number, number, string][] =>
  set.list
    .filter((o) => o.style === style && kinds.includes(o.kind))
    .flatMap((o) => o.parts.map((part): [number, number, string] => [o.index, part.index, ink]));

// The reader's dress: Madinah kabir medallion and band as line art, every
// part in the ornament ink, and no border round the page or its margin marks.
export const readerDress = (set: QvpOrnaments, ornamentInk: string): Dress => ({
  ornaments: set,
  style: MADINAH_KABIR,
  pageFrame: null,
  marginFrame: null,
  lineArt: true,
  colors: paintedParts(set, MADINAH_KABIR, PAINTED_KINDS, ornamentInk),
});

// One style's surah band as line art in one ink, and nothing else.
export const bandDress = (set: QvpOrnaments, style: string, ink: string): Dress => ({
  ornaments: set,
  ayahMark: null,
  surahHeader: style,
  pageFrame: null,
  marginFrame: null,
  lineArt: true,
  colors: paintedParts(set, style, [EngineOrnamentKind.SURAH_HEADER], ink),
});

/** A band design of the set: its style, and the set's own name for it. */
type BandDesign = { style: string; name: string };

export const bandDesigns = (set: QvpOrnaments): BandDesign[] =>
  set.list
    .filter((o) => o.kind === EngineOrnamentKind.SURAH_HEADER)
    .map((o) => ({ style: o.style, name: o.riwayah }));

// The medallion's crown rises this share of the mark's radius above its circle.
// Measured on device; the artwork states no tie to the engine's radius.
export const MADINAH_KABIR_CROWN = 0.17;

/**
 * The surah band as the engine draws it, in units of a page `page` wide: how far
 * it reaches from the middle of its header's box, to each side and up and down.
 * The band is as wide as the text column on every page, while the box follows the
 * printed band, so the box's middle can sit 1.3 units off; `side` has room for it.
 * Measured on all 114 bands of engine 0.15.0; measure again when the engine changes.
 */
export const BAND_ART = { page: 345, side: 163.8, reach: 20.2 } as const;
