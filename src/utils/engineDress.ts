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
