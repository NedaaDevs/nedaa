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
// part in the ornament ink, and no page border.
export const readerDress = (set: QvpOrnaments, ornamentInk: string): Dress => ({
  ornaments: set,
  style: MADINAH_KABIR,
  pageFrame: null,
  lineArt: true,
  colors: paintedParts(set, MADINAH_KABIR, PAINTED_KINDS, ornamentInk),
});

// One style's surah band as line art in one ink, and nothing else.
export const bandDress = (set: QvpOrnaments, style: string, ink: string): Dress => ({
  ornaments: set,
  ayahMark: null,
  surahHeader: style,
  pageFrame: null,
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
 * The surah band as the engine draws it, in units of a page `page` wide: its
 * sides, and how far it reaches above and below the middle of its header's box.
 * The engine draws one size on every page, while the box follows the printed
 * band, which is a third narrower on the first two pages. Measured on all 114
 * bands of engine 0.12.0; measure again when the engine changes.
 */
export const BAND_ART = { page: 345, left: 5.3, right: 339.7, reach: 20.75 } as const;
