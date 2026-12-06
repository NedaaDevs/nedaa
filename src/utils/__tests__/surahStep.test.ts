import { adjacentSurah, playErrorOf, stepBetween } from "@/utils/surahStep";
import { QURAN_PLAY_ERROR, SURAH_STEP } from "@/constants/QuranListen";

const every = () => true;

describe("adjacentSurah", () => {
  it("follows the surah order", () => {
    expect(adjacentSurah(18, 1, every)).toBe(19);
    expect(adjacentSurah(18, -1, every)).toBe(17);
  });

  it("has nothing before the first surah or after the last", () => {
    expect(adjacentSurah(1, -1, every)).toBeNull();
    expect(adjacentSurah(114, 1, every)).toBeNull();
  });

  it("skips the surahs it cannot play", () => {
    const onPhone = new Set([2, 18, 36]);
    const playable = (surah: number) => onPhone.has(surah);

    expect(adjacentSurah(18, 1, playable)).toBe(36);
    expect(adjacentSurah(18, -1, playable)).toBe(2);
    expect(adjacentSurah(36, 1, playable)).toBeNull();
  });
});

describe("playErrorOf", () => {
  it("blames the download for a file on the phone, else the connection", () => {
    expect(playErrorOf("file:///doc/quran/18.mp3")).toBe(QURAN_PLAY_ERROR.DOWNLOAD);
    expect(playErrorOf("https://cdn.example/18.mp3")).toBe(QURAN_PLAY_ERROR.STREAM);
  });
});

describe("stepBetween", () => {
  it("reads a move to a later track as a step on, and to an earlier one as a step back", () => {
    expect(stepBetween(17, 18, 114)).toBe(SURAH_STEP.NEXT);
    expect(stepBetween(17, 16, 114)).toBe(SURAH_STEP.PREVIOUS);
  });

  it("reads a wrap past either end as the step that made it", () => {
    expect(stepBetween(113, 0, 114)).toBe(SURAH_STEP.NEXT);
    expect(stepBetween(0, 113, 114)).toBe(SURAH_STEP.PREVIOUS);
  });
});
