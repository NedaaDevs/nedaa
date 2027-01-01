import { EngineData } from "@/services/quran-engine/engineData";
import { expoEngineIo } from "@/services/quran-engine/engineIo";
import { getShownMushaf } from "@/services/quran-engine/shownMushaf";
import type { AyahsIn } from "@/services/quran-audio/repeatPlan";
import { AppLogger } from "@/utils/appLogger";
import { pageIndexFromAtlas, type EngineAtlasJson, type PageIndex } from "@/utils/mushafAddress";

const log = AppLogger.create("quran-engine");

type Atlas = { uri: string; index: PageIndex; ayahs: ReadonlyMap<number, number> };
let cached: Atlas | null = null;

// The installed data's page index, read once from its atlas.json; null until
// the data is installed, or when its atlas cannot be read.
export const getEnginePageIndex = (): PageIndex | null => readAtlas()?.index ?? null;

// How many ayahs each surah has, from the same atlas; null as the index is.
export const getEngineAyahsIn = (): AyahsIn | null => {
  const ayahs = readAtlas()?.ayahs;
  return ayahs ? (surah) => ayahs.get(surah) ?? 0 : null;
};

const readAtlas = (): Atlas | null => {
  const uri = EngineData.atlasJsonUri();
  if (!uri) return null;
  if (cached?.uri === uri) return cached;
  try {
    const text = expoEngineIo.readText(uri);
    if (!text) return null;
    const atlas = JSON.parse(text) as EngineAtlasJson;
    const ayahs = new Map(atlas.surahs.map((s) => [s.n, s.ayahs]));
    cached = { uri, index: pageIndexFromAtlas(atlas, getShownMushaf()), ayahs };
  } catch (error) {
    log.e("Atlas", "Engine atlas unreadable", error instanceof Error ? error : undefined);
    return null;
  }
  return cached;
};

// The surah of the first ayah on a page; 1 until the page index is read.
export const surahForPage = (page: number): number =>
  getEnginePageIndex()?.firstAyahOn(page)?.surah ?? 1;
