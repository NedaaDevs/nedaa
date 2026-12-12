import { EngineData } from "@/services/quran-engine/engineData";
import { expoEngineIo } from "@/services/quran-engine/engineIo";
import { AppLogger } from "@/utils/appLogger";
import { pageIndexFromAtlas, type EngineAtlasJson, type PageIndex } from "@/utils/mushafAddress";

const log = AppLogger.create("quran-engine");

let cached: { uri: string; index: PageIndex } | null = null;

// The installed data's page index, read once from its atlas.json; null until
// the data is installed, or when its atlas cannot be read.
export const getEnginePageIndex = (): PageIndex | null => {
  const uri = EngineData.atlasJsonUri();
  if (!uri) return null;
  if (cached?.uri === uri) return cached.index;
  try {
    const text = expoEngineIo.readText(uri);
    if (!text) return null;
    cached = { uri, index: pageIndexFromAtlas(JSON.parse(text) as EngineAtlasJson) };
  } catch (error) {
    log.e("Atlas", "Engine atlas unreadable", error instanceof Error ? error : undefined);
    return null;
  }
  return cached.index;
};

// The surah of the first ayah on a page; 1 until the page index is read.
export const surahForPage = (page: number): number =>
  getEnginePageIndex()?.firstAyahOn(page)?.surah ?? 1;
