import type { ParseKeys } from "i18next";
import type { ImageSourcePropType } from "react-native";

import { EngineMushaf } from "@/enums/quranReader";

type MushafCopy = { name: ParseKeys; print: ParseKeys };

export const ENGINE_MUSHAF_COPY = {
  [EngineMushaf.MADINAH_1441]: { name: "quran.mushaf.name1441", print: "quran.mushaf.print1441" },
  [EngineMushaf.MADINAH_1405]: { name: "quran.version.v1", print: "quran.mushaf.print1405" },
} as const satisfies Record<EngineMushaf, MushafCopy>;

/** Offline: whether the download carries on by itself, or a tap must start it. */
export const engineOfflineCopy = (resumes: boolean) =>
  resumes ? "quran.engine.offline" : "quran.engine.needsConnection";

/** What of a mushaf a picture shows. */
export const MUSHAF_PICTURE = { PHRASE: "phrase", PAGE: "page" } as const;
export type MushafPictureKind = (typeof MUSHAF_PICTURE)[keyof typeof MUSHAF_PICTURE];

type Pictures = { ratio: number; sources: Record<EngineMushaf, ImageSourcePropType> };

// The same words, then the same page, in each mushaf: black ink on a clear
// ground, to be tinted with the page's ink. One frame holds both mushafs, so
// what stands beside or below the pictures lines up.
export const ENGINE_MUSHAF_PHRASE: Pictures = {
  ratio: 61.32 / 24.61,
  sources: {
    [EngineMushaf.MADINAH_1441]: require("@/../assets/images/quran-mushafs/phrase-1441.png"),
    [EngineMushaf.MADINAH_1405]: require("@/../assets/images/quran-mushafs/phrase-1405.png"),
  },
};

export const ENGINE_MUSHAF_PAGE: Pictures = {
  ratio: 640 / 887,
  sources: {
    [EngineMushaf.MADINAH_1441]: require("@/../assets/images/quran-mushafs/page-1441.png"),
    [EngineMushaf.MADINAH_1405]: require("@/../assets/images/quran-mushafs/page-1405.png"),
  },
};
