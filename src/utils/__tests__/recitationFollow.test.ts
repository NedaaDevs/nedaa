import { LAYER } from "@quran.ws/qvp-react-native";

import { ENGINE_BAND, ENGINE_HIGHLIGHT_MODE, RECITATION_GLIDE_MS } from "@/constants/QuranEngine";
import type { PageIndex } from "@/utils/mushafAddress";
import {
  firstAyahShown,
  followPageFor,
  recitationBand,
  shownPagesOf,
} from "@/utils/recitationFollow";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

// Page 1: 1:1-7; page 2: 2:1-5; page 3: 2:6-16.
const index: PageIndex = {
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
        ms: RECITATION_GLIDE_MS,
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
    expect(band?.style?.ms).toBe(0);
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
