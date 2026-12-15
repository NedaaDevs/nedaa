import type { Dress, OrnamentKind, QvpOrnaments } from "@quran.ws/qvp-react-native";

import { EngineOrnamentKind } from "@/enums/quranReader";

export const MADINAH_KABIR = "mushaf-hafs-madinah-kabir";

const PAINTED_KINDS: readonly OrnamentKind[] = [
  EngineOrnamentKind.AYAH_MARK,
  EngineOrnamentKind.SURAH_HEADER,
];

// The reader's dress: Madinah kabir medallion and band as line art, every
// part in the ornament ink, and no page border.
export const readerDress = (set: QvpOrnaments, ornamentInk: string): Dress => ({
  ornaments: set,
  style: MADINAH_KABIR,
  pageFrame: null,
  lineArt: true,
  colors: set.list
    .filter((o) => o.style === MADINAH_KABIR && PAINTED_KINDS.includes(o.kind))
    .flatMap((o) =>
      o.parts.map((part) => [o.index, part.index, ornamentInk] as [number, number, string])
    ),
});

// The medallion's crown rises this share of the mark's radius above its circle.
// Measured on device; the artwork states no tie to the engine's radius.
export const MADINAH_KABIR_CROWN = 0.17;
