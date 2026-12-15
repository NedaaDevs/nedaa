// The engine's page index, read from the fixture atlas instead of installed data.
import { pageIndexFromAtlas, type EngineAtlasJson } from "@/utils/mushafAddress";
import atlas from "@/utils/__tests__/fixtures/engine/atlas.json";

// The fixture typed as an atlas: a JSON import widens each tuple.
export const fixtureAtlas: EngineAtlasJson = {
  pages: atlas.pages.map(([page, first, last, juz]) => [
    Number(page),
    String(first),
    String(last),
    Number(juz),
  ]),
  surahs: atlas.surahs,
  rubu_al_hizbs: atlas.rubu_al_hizbs.map(([n, key, page]) => [
    Number(n),
    String(key),
    Number(page),
  ]),
};

const index = pageIndexFromAtlas(fixtureAtlas);

export const getEnginePageIndex = () => index;

export const surahForPage = (page: number): number => index.firstAyahOn(page)?.surah ?? 1;

const ayahs = new Map(fixtureAtlas.surahs.map((s) => [s.n, s.ayahs]));

export const getEngineAyahsIn = () => (surah: number) => ayahs.get(surah) ?? 0;
