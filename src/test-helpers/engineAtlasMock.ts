// The engine's page index, read from the fixture atlas instead of installed data.
import { EngineMushaf } from "@/enums/quranReader";
import { pageIndexFromAtlas, type EngineAtlasJson } from "@/utils/mushafAddress";
import atlas from "@/utils/__tests__/fixtures/engine/atlas.json";
import atlas1405 from "@/utils/__tests__/fixtures/engine/atlas-1405.json";

// The fixture typed as an atlas: a JSON import widens each tuple.
const typed = (raw: typeof atlas | typeof atlas1405): EngineAtlasJson => ({
  pages: raw.pages.map(([page, first, last, words]) => [
    Number(page),
    String(first),
    String(last),
    Number(words),
  ]),
  surahs: raw.surahs,
  rubu_al_hizbs: raw.rubu_al_hizbs.map(([n, key, page]) => [Number(n), String(key), Number(page)]),
});
export const fixtureAtlas = typed(atlas);
export const fixtureAtlas1405 = typed(atlas1405);

const index = pageIndexFromAtlas(fixtureAtlas);

export const getEnginePageIndex = () => index;

const index1405 = pageIndexFromAtlas(fixtureAtlas1405, EngineMushaf.MADINAH_1405);

const INDEXES = {
  [EngineMushaf.MADINAH_1441]: index,
  [EngineMushaf.MADINAH_1405]: index1405,
} satisfies Record<EngineMushaf, unknown>;

// The index of one print, for a reader that changes prints.
export const pageIndexOf = (mushaf: EngineMushaf) => INDEXES[mushaf];

export const surahForPage = (page: number): number => index.firstAyahOn(page)?.surah ?? 1;

const ayahs = new Map(fixtureAtlas.surahs.map((s) => [s.n, s.ayahs]));

export const getEngineAyahsIn = () => (surah: number) => ayahs.get(surah) ?? 0;
