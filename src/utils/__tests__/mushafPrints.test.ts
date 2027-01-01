import { TOTAL_PAGES } from "@/constants/Quran";
import { MushafVersion } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import { fixtureAtlas, fixtureAtlas1405 } from "@/test-helpers/engineAtlasMock";
import {
  engineOpensAt,
  isEnginePlace,
  pageIndexFromAtlas,
  resolveStoredPage,
  storedPageFor,
  storedPageOf,
} from "@/utils/mushafAddress";

const { MADINAH_1441, MADINAH_1405 } = EngineMushaf;
const of1441 = pageIndexFromAtlas(fixtureAtlas, MADINAH_1441);
const of1405 = pageIndexFromAtlas(fixtureAtlas1405, MADINAH_1405);
const INDEXES = [of1441, of1405];
// The print each image edition shows.
const PRINT_OF = {
  [MushafVersion.V1]: of1405,
  [MushafVersion.V2]: of1441,
  [MushafVersion.V4]: of1441,
};
const VERSIONS = Object.values(MushafVersion);
const PAGES = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1);

const pairs = INDEXES.flatMap((index) =>
  VERSIONS.map((version) => [index.mushaf, version, index] as const)
);

describe("saved pages with either print on the phone", () => {
  it.each(pairs)("%s opens a %s page on the page holding its first ayah", (_m, version, index) => {
    const wrong = PAGES.filter((page) => {
      const first = PRINT_OF[version].firstAyahOn(page)!;
      const opened = resolveStoredPage(index, page, version);
      return (
        opened?.surah !== first.surah ||
        opened.ayah !== first.ayah ||
        opened.page !== index.pageOf(first.surah, first.ayah)
      );
    });
    expect(wrong).toEqual([]);
  });

  it.each(pairs)("%s saves every ayah as the %s page that prints it", (_m, version, index) => {
    const wrong = PAGES.flatMap((page) => [...index.ayahsOn(page)]).filter(
      (at) => storedPageOf(index, at, version) !== PRINT_OF[version].pageOf(at.surah, at.ayah)
    );
    expect(wrong).toEqual([]);
  });
});

describe("the reading place when the print changes", () => {
  const changes = [
    [of1441, of1405],
    [of1405, of1441],
  ].flatMap(([from, to]) => VERSIONS.map((v) => [from.mushaf, to.mushaf, v, from, to] as const));

  it.each(changes)("%s to %s keeps the top ayah, edition %s", (_f, _t, version, from, to) => {
    const lost = PAGES.filter((page) => {
      const stored = storedPageFor(from, page, version);
      const place = { page, stored, version, mushaf: from.mushaf };
      const top = from.firstAyahOn(page)!;
      return engineOpensAt(to, stored, version, place) !== to.pageOf(top.surah, top.ayah);
    });
    expect(lost).toEqual([]);
  });

  it.each(changes)(
    "%s to %s and back opens the same page, edition %s",
    (_f, _t, version, from, to) => {
      const moved = PAGES.filter((page) => {
        const stored = storedPageFor(from, page, version);
        const place = { page, stored, version, mushaf: from.mushaf };
        engineOpensAt(to, stored, version, place);
        return engineOpensAt(from, stored, version, place) !== page;
      });
      expect(moved).toEqual([]);
    }
  );

  it("reads a place saved without a print as one on the 1441 pages", () => {
    const place = { page: 600, stored: 600, version: MushafVersion.V2 };
    expect(isEnginePlace(place)).toBe(true);
    expect(engineOpensAt(of1441, 600, MushafVersion.V2, place)).toBe(600);
    const top = of1441.firstAyahOn(600)!;
    const moved = of1405.pageOf(top.surah, top.ayah);
    expect(moved).not.toBe(600);
    expect(engineOpensAt(of1405, 600, MushafVersion.V2, place)).toBe(moved);
  });

  it("refuses a place of a print it does not know", () => {
    const place = { page: 3, stored: 3, version: MushafVersion.V2, mushaf: "other" };
    expect(isEnginePlace(place)).toBe(false);
  });
});
