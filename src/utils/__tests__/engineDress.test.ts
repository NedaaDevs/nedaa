import type { Ornament, QvpOrnaments } from "@quran.ws/qvp-react-native";

import { MADINAH_KABIR, bandDesigns, bandDress, readerDress } from "@/utils/engineDress";

const ornament = (
  index: number,
  kind: Ornament["kind"],
  style: string,
  parts: number
): Ornament => ({
  index,
  kind,
  style,
  lineage: "scan",
  riwayah: "hafs",
  hasPlaques: false,
  licence: { id: "x", status: "ok", redistributable: true, attribution: "" },
  parts: Array.from({ length: parts }, (_, i) => ({
    index: i,
    color: 0,
    stroke: false,
    name: `p${i}`,
  })),
});

const SET = {
  id: 7,
  list: [
    ornament(0, "ayah_mark", MADINAH_KABIR, 2),
    ornament(1, "surah_header", MADINAH_KABIR, 3),
    ornament(2, "page_frame", MADINAH_KABIR, 1),
    ornament(3, "ayah_mark", "mushaf-qalon", 2),
  ],
} as unknown as QvpOrnaments;

describe("readerDress", () => {
  const dress = readerDress(SET, "#8B6914");

  it("dresses the page in Madinah kabir line art with no border", () => {
    expect(dress.ornaments).toBe(SET);
    expect(dress.style).toBe("mushaf-hafs-madinah-kabir");
    expect(dress.pageFrame).toBeNull();
    expect(dress.lineArt).toBe(true);
  });

  it("paints every part of the medallion and the band in the ornament ink", () => {
    expect(dress.colors).toEqual([
      [0, 0, "#8B6914"],
      [0, 1, "#8B6914"],
      [1, 0, "#8B6914"],
      [1, 1, "#8B6914"],
      [1, 2, "#8B6914"],
    ]);
  });
});

describe("bandDress", () => {
  it("dresses only the band, every part in one ink", () => {
    const dress = bandDress(SET, MADINAH_KABIR, "#FFFFFF");
    expect(dress.surahHeader).toBe(MADINAH_KABIR);
    expect(dress.ayahMark).toBeNull();
    expect(dress.pageFrame).toBeNull();
    expect(dress.colors).toEqual([
      [1, 0, "#FFFFFF"],
      [1, 1, "#FFFFFF"],
      [1, 2, "#FFFFFF"],
    ]);
  });
});

describe("both dresses", () => {
  // The style brings its own margin frame unless the dress says none.
  it.each([
    ["the reader's", readerDress(SET, "#8B6914")],
    ["the band's", bandDress(SET, MADINAH_KABIR, "#FFFFFF")],
  ])("leave %s margins bare", (_, dress) => {
    expect(dress).toMatchObject({ marginFrame: null });
  });
});

describe("bandDesigns", () => {
  it("names each style that has a band", () => {
    expect(bandDesigns(SET)).toEqual([{ style: MADINAH_KABIR, name: "hafs" }]);
  });
});
