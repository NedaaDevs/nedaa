// The engine's page index, read from the fixture atlas instead of installed data.
import { pageIndexFromAtlas, type EngineAtlasJson } from "@/utils/mushafAddress";
import atlas from "@/utils/__tests__/fixtures/engine/atlas.json";

const index = pageIndexFromAtlas(atlas as unknown as EngineAtlasJson);

export const getEnginePageIndex = () => index;

export const surahForPage = (page: number): number => index.firstAyahOn(page)?.surah ?? 1;
