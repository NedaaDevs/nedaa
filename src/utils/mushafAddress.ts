import { TOTAL_PAGES } from "@/constants/Quran";
import { MushafVersion } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";

// The engine atlas.json: pages as [page, first "s:a", last "s:a", words].
export type EngineAtlasJson = {
  pages: [number, string, string, number][];
  surahs: { n: number; page: number; ayahs: number }[];
  rubu_al_hizbs: [number, string, number][];
};

export type AyahRef = { surah: number; ayah: number };

// Ayah to engine page, and the first ayah each engine page prints.
export type PageIndex = {
  // The print the pages are of.
  mushaf: EngineMushaf;
  pageOf: (surah: number, ayah: number) => number | null;
  firstAyahOn: (page: number) => AyahRef | null;
  // In reading order; empty for a page the atlas lacks.
  ayahsOn: (page: number) => readonly AyahRef[];
};

// Reads an ayah key, "surah:ayah", as the engine writes it.
export const parseKey = (key: string): AyahRef => {
  const [surah, ayah] = key.split(":").map(Number);
  return { surah, ayah };
};

// Throws on an atlas whose page runs past the last surah.
export const pageIndexFromAtlas = (
  atlas: EngineAtlasJson,
  mushaf: EngineMushaf = EngineMushaf.MADINAH_1441
): PageIndex => {
  const ayahCount = new Map(atlas.surahs.map((s) => [s.n, s.ayahs]));
  const lastSurah = Math.max(0, ...ayahCount.keys());
  const pageByAyah = new Map<string, number>();
  const firstByPage = new Map<number, AyahRef>();
  const ayahsByPage = new Map<number, AyahRef[]>();
  for (const [page, first, last] of atlas.pages) {
    firstByPage.set(page, parseKey(first));
    const onPage: AyahRef[] = [];
    ayahsByPage.set(page, onPage);
    let { surah, ayah } = parseKey(first);
    for (;;) {
      const key = `${surah}:${ayah}`;
      pageByAyah.set(key, page);
      onPage.push({ surah, ayah });
      if (key === last) break;
      ayah += 1;
      if (ayah > (ayahCount.get(surah) ?? 0)) {
        surah += 1;
        ayah = 1;
      }
      if (surah > lastSurah) throw new Error(`Atlas page ${page} ends past the Mushaf`);
    }
  }
  return {
    mushaf,
    pageOf: (surah, ayah) => pageByAyah.get(`${surah}:${ayah}`) ?? null,
    firstAyahOn: (page) => firstByPage.get(page) ?? null,
    ayahsOn: (page) => ayahsByPage.get(page) ?? [],
  };
};

// Each print's first ayah on the 25 pages where the two prints differ.
const FIRST_AYAH_BY_PAGE: Record<EngineMushaf, Readonly<Record<number, AyahRef>>> = {
  [EngineMushaf.MADINAH_1441]: {
    121: { surah: 5, ayah: 78 },
    122: { surah: 5, ayah: 84 },
    123: { surah: 5, ayah: 91 },
    145: { surah: 6, ayah: 131 },
    532: { surah: 55, ayah: 19 },
    533: { surah: 55, ayah: 42 },
    534: { surah: 55, ayah: 70 },
    565: { surah: 68, ayah: 17 },
    568: { surah: 69, ayah: 36 },
    570: { surah: 70, ayah: 41 },
    576: { surah: 74, ayah: 19 },
    584: { surah: 79, ayah: 17 },
    586: { surah: 80, ayah: 41 },
    588: { surah: 83, ayah: 5 },
    589: { surah: 83, ayah: 34 },
    590: { surah: 84, ayah: 25 },
    592: { surah: 87, ayah: 11 },
    593: { surah: 88, ayah: 23 },
    594: { surah: 89, ayah: 23 },
    595: { surah: 90, ayah: 19 },
    596: { surah: 92, ayah: 10 },
    597: { surah: 94, ayah: 3 },
    598: { surah: 96, ayah: 13 },
    599: { surah: 98, ayah: 6 },
    600: { surah: 100, ayah: 6 },
  },
  [EngineMushaf.MADINAH_1405]: {
    121: { surah: 5, ayah: 77 },
    122: { surah: 5, ayah: 83 },
    123: { surah: 5, ayah: 90 },
    145: { surah: 6, ayah: 132 },
    532: { surah: 55, ayah: 17 },
    533: { surah: 55, ayah: 41 },
    534: { surah: 55, ayah: 68 },
    565: { surah: 68, ayah: 16 },
    568: { surah: 69, ayah: 35 },
    570: { surah: 70, ayah: 40 },
    576: { surah: 74, ayah: 18 },
    584: { surah: 79, ayah: 16 },
    586: { surah: 81, ayah: 1 },
    588: { surah: 83, ayah: 7 },
    589: { surah: 83, ayah: 35 },
    590: { surah: 85, ayah: 1 },
    592: { surah: 87, ayah: 16 },
    593: { surah: 89, ayah: 1 },
    594: { surah: 89, ayah: 24 },
    595: { surah: 91, ayah: 1 },
    596: { surah: 92, ayah: 15 },
    597: { surah: 95, ayah: 1 },
    598: { surah: 97, ayah: 1 },
    599: { surah: 98, ayah: 8 },
    600: { surah: 100, ayah: 10 },
  },
};

// The print an image edition shows.
const printOf = (version: MushafVersion): EngineMushaf =>
  version === MushafVersion.V1 ? EngineMushaf.MADINAH_1405 : EngineMushaf.MADINAH_1441;

// The first ayah of a page in either print, whichever print the index is of.
const firstAyahIn = (index: PageIndex, page: number, mushaf: EngineMushaf): AyahRef | null =>
  FIRST_AYAH_BY_PAGE[mushaf][page] ?? index.firstAyahOn(page);

// A saved page of an image edition, as the engine page printing its first
// ayah.
export const resolveStoredPage = (
  index: PageIndex,
  page: number,
  fromVersion: MushafVersion
): (AyahRef & { page: number }) | null => {
  if (!Number.isInteger(page) || page < 1 || page > TOTAL_PAGES) return null;
  const first = firstAyahIn(index, page, printOf(fromVersion));
  if (!first) return null;
  const enginePage = index.pageOf(first.surah, first.ayah);
  if (enginePage === null) return null;
  return { page: enginePage, surah: first.surah, ayah: first.ayah };
};

const isAtOrBefore = (a: AyahRef, b: AyahRef) =>
  a.surah < b.surah || (a.surah === b.surah && a.ayah <= b.ayah);

// The page of the reader's edition that prints an ayah, or null outside it.
export const storedPageOf = (index: PageIndex, ayah: AyahRef, version: MushafVersion) => {
  const enginePage = index.pageOf(ayah.surah, ayah.ayah);
  if (enginePage === null || printOf(version) === index.mushaf) return enginePage;
  // The other print has the ayah at most one page further on.
  for (let page = Math.min(enginePage + 1, TOTAL_PAGES); page > 1; page--) {
    const first = resolveStoredPage(index, page, version);
    if (first && isAtOrBefore(first, ayah)) return page;
  }
  return 1;
};

// The page of the reader's edition to save for an engine page: the one that
// prints its top ayah.
export const storedPageFor = (index: PageIndex, enginePage: number, version: MushafVersion) => {
  const top = index.firstAyahOn(enginePage);
  return (top && storedPageOf(index, top, version)) ?? enginePage;
};

// The engine page last turned to and the print it is of, with the stored page
// and edition it wrote. A place saved without a print is of the 1441 pages.
export type EnginePlace = {
  page: number;
  stored: number;
  version: MushafVersion;
  mushaf?: EngineMushaf;
};

const mushafOfPlace = ({ mushaf }: Pick<EnginePlace, "mushaf">): EngineMushaf =>
  mushaf ?? EngineMushaf.MADINAH_1441;

const isPage = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= TOTAL_PAGES;

export const isEnginePlace = (value: unknown): value is EnginePlace => {
  if (!value || typeof value !== "object") return false;
  const { page, stored, version, mushaf } = value as Record<string, unknown>;
  return (
    isPage(page) &&
    isPage(stored) &&
    (Object.values(MushafVersion) as unknown[]).includes(version) &&
    (mushaf === undefined || (Object.values(EngineMushaf) as unknown[]).includes(mushaf))
  );
};

// The page to show for a place: its own, or in the other print the page that
// holds its top ayah.
const pageOfPlace = (index: PageIndex, place: EnginePlace): number => {
  const mushaf = mushafOfPlace(place);
  if (mushaf === index.mushaf) return place.page;
  const top = firstAyahIn(index, place.page, mushaf);
  return (top && index.pageOf(top.surah, top.ayah)) ?? place.page;
};

// Where the engine opens a stored page: its own page while the place it wrote
// still stands, a pending jump's printed page, else where the page begins.
export const engineOpensAt = (
  index: PageIndex,
  stored: number,
  version: MushafVersion,
  place: EnginePlace | null,
  pending: (AyahRef & { page: number }) | null = null
) => {
  if (place?.stored === stored && place.version === version) return pageOfPlace(index, place);
  const jumped = pending?.page === stored ? index.pageOf(pending.surah, pending.ayah) : null;
  return jumped ?? resolveStoredPage(index, stored, version)?.page ?? stored;
};
