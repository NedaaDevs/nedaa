import { LAYER } from "@quran.ws/qvp-react-native";

import { ENGINE_BAND, ENGINE_HIGHLIGHT_MODE, RECITATION_GLIDE_MS } from "@/constants/QuranEngine";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { PAGE_456_ENTRIES } from "@/utils/__tests__/fixtures/tajweed/page456";
import { parseKey, type AyahRef, type PageIndex } from "@/utils/mushafAddress";
import { ayahKey } from "@/utils/quranVerse";
import {
  engineWordKey,
  firstAyahShown,
  followPageFor,
  pageLastWords,
  recitationBand,
  type PageLastWords,
  shownPagesOf,
} from "@/utils/recitationFollow";
import { EngineMushaf, RecitationFollowLevel } from "@/enums/quranReader";
import { availableFollowLevel } from "@/utils/recitationFollowLevel";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

// Page 1: 1:1-7; page 2: 2:1-5; page 3: 2:6-16.
const index: PageIndex = {
  mushaf: EngineMushaf.MADINAH_1441,
  pageOf: (surah, ayah) => {
    if (surah === 1) return 1;
    if (surah === 2 && ayah <= 5) return 2;
    if (surah === 2 && ayah <= 16) return 3;
    return null;
  },
  firstAyahOn: () => null,
  ayahsOn: () => [],
};

describe("recitationBand", () => {
  it("draws one band, under the selection, on the page that prints the ayah", () => {
    const band = recitationBand({
      playing: { surah: 2, ayah: 3 },
      page: 2,
      index,
      colour: "wash",
      still: false,
    });
    expect(band).toEqual({
      id: ENGINE_BAND.RECITATION,
      target: "2:3",
      style: {
        mode: ENGINE_HIGHLIGHT_MODE.BAND,
        band: "wash",
        layer: LAYER.HIGHLIGHT,
        transitionMs: RECITATION_GLIDE_MS,
      },
    });
  });

  it("gives the engine the paper's wash as hex", () => {
    const band = recitationBand({
      playing: { surah: 2, ayah: 3 },
      page: 2,
      index,
      colour: "rgba(170, 130, 50, 0.18)",
      still: false,
    });
    expect(band?.style?.band).toBe("#aa82322e");
  });

  it("draws nothing on another page or with nothing playing", () => {
    const at = { index, colour: "wash", still: false };
    expect(recitationBand({ ...at, playing: { surah: 2, ayah: 3 }, page: 3 })).toBeNull();
    expect(recitationBand({ ...at, playing: null, page: 2 })).toBeNull();
  });

  it("jumps instead of gliding under Reduce Motion", () => {
    const band = recitationBand({
      playing: { surah: 1, ayah: 2 },
      page: 1,
      index,
      colour: "wash",
      still: true,
    });
    expect(band?.style?.transitionMs).toBe(0);
  });

  it("gives each ayah a band of its own when it does not glide", () => {
    const at = { page: 2, index, colour: "wash" };
    const idOf = (ayah: number, still: boolean) =>
      recitationBand({ ...at, still, playing: { surah: 2, ayah } })?.id;
    expect(idOf(3, true)).not.toBe(idOf(4, true));
    expect(idOf(3, false)).toBe(idOf(4, false));
  });
});

describe("shownPagesOf", () => {
  it("is the page alone, or both pages of its spread", () => {
    expect(shownPagesOf(3, false)).toEqual([3]);
    expect(shownPagesOf(4, true)).toEqual([3, 4]);
  });
});

// The band and the turn read one index: the band's page is the page the
// follow turns to, and only when that page is off screen.
describe("recitationBand with followPageFor", () => {
  const PAGES = [1, 2, 3];
  it.each([
    { name: "a page turned away from", playing: { surah: 2, ayah: 7 }, shown: [2], band: 3 },
    { name: "the page on screen", playing: { surah: 2, ayah: 7 }, shown: [3], band: 3 },
    { name: "the facing page", playing: { surah: 2, ayah: 3 }, shown: [2, 3], band: 2 },
    { name: "an ayah with no page", playing: { surah: 9, ayah: 1 }, shown: [2], band: null },
  ])("agree on $name", ({ playing, shown, band }) => {
    const banded = PAGES.filter(
      (page) => recitationBand({ playing, page, index, colour: "wash", still: false }) != null
    );
    expect(banded).toEqual(band == null ? [] : [band]);
    const turn = band != null && !shown.includes(band) ? band : null;
    expect(followPageFor({ playing, shown, index })).toBe(turn);
  });
});

describe("firstAyahShown", () => {
  const first = { ...index, firstAyahOn: (page: number) => ({ surah: page, ayah: 1 }) };

  it("starts a page alone at its first ayah", () => {
    expect(firstAyahShown(first, 2, false)).toEqual({ surah: 2, ayah: 1 });
  });

  it("starts a spread at the right page's first ayah, the earlier page", () => {
    expect(firstAyahShown(first, 2, true)).toEqual({ surah: 1, ayah: 1 });
  });

  it("has no ayah for a page the index lacks", () => {
    expect(firstAyahShown(index, 2, false)).toBeNull();
  });
});

describe("followPageFor", () => {
  it("is the playing ayah's page when it is not on screen", () => {
    expect(followPageFor({ playing: { surah: 2, ayah: 7 }, shown: [2], index })).toBe(3);
  });

  it("is null when the ayah is on screen, unplaced, or nothing plays", () => {
    expect(followPageFor({ playing: { surah: 2, ayah: 7 }, shown: [3, 4], index })).toBeNull();
    expect(followPageFor({ playing: { surah: 9, ayah: 1 }, shown: [2], index })).toBeNull();
    expect(followPageFor({ playing: null, shown: [2], index })).toBeNull();
  });
});

describe("engineWordKey", () => {
  it.each([1, 2, 3])("is the engine's own key for word %i of 38:43", (word) => {
    const key = engineWordKey({ surah: 38, ayah: 43 }, word);
    expect(key).toBe(`38:43:${word}`);
    expect(PAGE_456_ENTRIES.some(([wordKey]) => wordKey === key)).toBe(true);
  });
});

describe("pageLastWords", () => {
  it("keeps each ayah's highest word number", () => {
    const words = [
      { ayahKey: "2:6", word: 1 },
      { ayahKey: "2:6", word: 9 },
      { ayahKey: "2:6", word: 4 },
      { ayahKey: "2:7", word: 2 },
    ];
    expect([...pageLastWords(words)]).toEqual([
      ["2:6", 9],
      ["2:7", 2],
    ]);
  });
});

describe("availableFollowLevel", () => {
  it.each([
    [RecitationFollowLevel.WORD, true, RecitationFollowLevel.WORD],
    [RecitationFollowLevel.WORD, false, RecitationFollowLevel.VERSE],
    [RecitationFollowLevel.VERSE, false, RecitationFollowLevel.VERSE],
    [RecitationFollowLevel.OFF, false, RecitationFollowLevel.OFF],
  ])("shows %s with timings %s as %s", (level, timed, shown) => {
    expect(availableFollowLevel(level, timed)).toBe(shown);
  });
});

describe("recitationBand for a word", () => {
  const engine = getEnginePageIndex();
  const page = 456;
  // The page's words as the engine keys them: a word key, then its rules.
  const words = PAGE_456_ENTRIES.map(([wordKey]) => {
    const [surah, ayah, word] = wordKey.split(":").map(Number);
    return { ayahKey: ayahKey({ surah, ayah }), word };
  });
  const lastWords = pageLastWords(words);
  const markOn = (
    onPage: number,
    ayah: AyahRef,
    index: number,
    last: PageLastWords | null = lastWords
  ) =>
    recitationBand({
      playing: ayah,
      page: onPage,
      index: engine,
      colour: "#ffd700",
      still: false,
      word: { ayah, index },
      lastWords: last,
    });

  it("marks each word of the page's ayahs at once", () => {
    const band = markOn(page, { surah: 38, ayah: 43 }, 2);
    expect(band).toMatchObject({ target: "38:43:2", style: { transitionMs: 0 } });
  });

  it("gives each word a band of its own, so the iOS view draws every word", () => {
    // The iOS view keeps the page's ink by band ids, so a band moved under one id stays put.
    const ayah = { surah: 38, ayah: 43 };
    const ids = [1, 2, 3, 2].map((word) => markOn(page, ayah, word)?.id ?? "");
    expect(new Set(ids).size).toBe(3);
    expect(ids[1]).toBe(ids[3]);
    expect(ids.every((id) => id.startsWith(ENGINE_BAND.RECITATION))).toBe(true);
  });

  it("marks the ayah's last word for a timing word past it, on every ayah the page ends", () => {
    const ending = [...lastWords].filter(
      ([key]) => !engine.ayahsOn(page + 1).some((at) => ayahKey(at) === key)
    );
    expect(ending.length).toBeGreaterThan(10);
    for (const [key, last] of ending) {
      const ayah = parseKey(key);
      expect(markOn(page, ayah, last)?.target).toBe(engineWordKey(ayah, last));
      expect(markOn(page, ayah, last + 3)?.target).toBe(engineWordKey(ayah, last));
    }
  });

  it("leaves a word on the next page to that page", () => {
    // 38:61 continues onto the next page in this word list.
    const ayah = { surah: 38, ayah: 61 };
    const split = recitationBand({
      playing: ayah,
      page,
      index: { ...engine, ayahsOn: (p) => (p === page + 1 ? [ayah] : engine.ayahsOn(p)) },
      colour: "#ffd700",
      still: false,
      word: { ayah, index: 99 },
      lastWords,
    });
    expect(split).toBeNull();
  });

  it("targets an earlier page's word by a key this page lacks", () => {
    // The page opens mid 38:43: its words 1 and 2 are on the page before.
    const ayah = { surah: 38, ayah: 43 };
    const tail = words.filter((w) => !(w.ayahKey === "38:43" && w.word <= 2));
    const band = recitationBand({
      playing: ayah,
      page,
      index: { ...engine, ayahsOn: (p) => (p === page - 1 ? [ayah] : engine.ayahsOn(p)) },
      colour: "#ffd700",
      still: false,
      word: { ayah, index: 1 },
      lastWords: pageLastWords(tail),
    });
    // The engine resolves a word key it cannot find to no words: no mark here.
    expect(band?.target).toBe("38:43:1");
    expect(tail.some((w) => w.ayahKey === "38:43" && w.word === 1)).toBe(false);
  });

  it("marks the verse until the page's words are read", () => {
    expect(markOn(page, { surah: 38, ayah: 43 }, 2, null)?.target).toBe("38:43");
  });

  it("marks the playing verse on its page when the word's ayah is elsewhere", () => {
    const band = recitationBand({
      playing: { surah: 38, ayah: 43 },
      page,
      index: engine,
      colour: "#ffd700",
      still: false,
      word: { ayah: { surah: 38, ayah: 70 }, index: 2 },
      lastWords,
    });
    expect(band?.target).toBe("38:43");
  });
});
