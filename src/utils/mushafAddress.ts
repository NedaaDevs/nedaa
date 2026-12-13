import { TOTAL_PAGES } from "@/constants/Quran";
import { MushafVersion } from "@/enums/quran";

// The engine atlas.json: pages as [page, first "s:a", last "s:a", words].
export type EngineAtlasJson = {
  pages: [number, string, string, number][];
  surahs: { n: number; page: number; ayahs: number }[];
  rubu_al_hizbs: [number, string, number][];
};

export type AyahRef = { surah: number; ayah: number };

// Ayah to engine page, and the first ayah each engine page prints.
export type PageIndex = {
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
export const pageIndexFromAtlas = (atlas: EngineAtlasJson): PageIndex => {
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
    pageOf: (surah, ayah) => pageByAyah.get(`${surah}:${ayah}`) ?? null,
    firstAyahOn: (page) => firstByPage.get(page) ?? null,
    ayahsOn: (page) => ayahsByPage.get(page) ?? [],
  };
};

// The V1 print's first ayah on the 25 pages where it differs from the engine.
const V1_FIRST_AYAH_BY_PAGE: Readonly<Record<number, AyahRef>> = {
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
};

// A saved page of an image edition, as the engine page printing its first
// ayah. V2 and V4 share the engine's pages; V1 differs on 25 pages.
export const resolveStoredPage = (
  index: PageIndex,
  page: number,
  fromVersion: MushafVersion
): (AyahRef & { page: number }) | null => {
  if (!Number.isInteger(page) || page < 1 || page > TOTAL_PAGES) return null;
  const first =
    (fromVersion === MushafVersion.V1 ? V1_FIRST_AYAH_BY_PAGE[page] : undefined) ??
    index.firstAyahOn(page);
  if (!first) return null;
  const enginePage = index.pageOf(first.surah, first.ayah);
  if (enginePage === null) return null;
  return { page: enginePage, surah: first.surah, ayah: first.ayah };
};

// The page of the reader's edition to save for an engine page: the same page
// for V2 and V4; for V1, its last page that opens at or before it.
export const storedPageFor = (index: PageIndex, enginePage: number, version: MushafVersion) => {
  if (version !== MushafVersion.V1) return enginePage;
  for (let page = Math.min(enginePage + 1, TOTAL_PAGES); page > 1; page--) {
    const opens = resolveStoredPage(index, page, version)?.page;
    if (opens !== undefined && opens <= enginePage) return page;
  }
  return 1;
};
