import { DECORATION, type QvpPageViewHandle } from "@quran.ws/qvp-react-native";

import { textAnchorUnder } from "@/components/quran/engine/textAnchorUnder";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

const api = (hit: unknown, word: unknown) => {
  const hitTestView = jest.fn(async () => hit);
  const handle = { hitTestView, word: jest.fn(async () => word) };
  return { hitTestView, view: handle as unknown as QvpPageViewHandle };
};
// A finger on a page whose top is 20 down the screen.
const at = (x: number, y: number) => ({ x, y, absoluteY: y + 20 });

it("names the word between two fingers, and how far down the screen it is", async () => {
  const { hitTestView, view } = api({ word: 7, decoration: -1 }, { surah: 2, ayah: 255, word: 3 });
  expect(await textAnchorUnder(view, 42, [at(90, 280), at(190, 480)])).toEqual({
    page: 42,
    ayah: { surah: 2, ayah: 255 },
    index: 3,
    y: 400,
  });
  expect(hitTestView).toHaveBeenCalledWith(140, 380, { maxDistance: 0 });
});

it("names nothing where the page has no word to give", async () => {
  expect(await textAnchorUnder(api(null, null).view, 42, [at(1, 1)])).toBeNull();
  expect(await textAnchorUnder(null, 42, [at(1, 1)])).toBeNull();
});

it("names nothing when the page cannot be read", async () => {
  const { view } = api({ word: 7, decoration: -1 }, null);
  jest.mocked(view.word).mockRejectedValue(new Error("gone"));
  expect(await textAnchorUnder(view, 42, [at(1, 1)])).toBeNull();
});

describe("fingers on a drawing", () => {
  const words = [
    { surah: 8, ayah: 75, word: 9 },
    { surah: 9, ayah: 1, word: 1 },
    { surah: 9, ayah: 1, word: 2 },
    { surah: 9, ayah: 2, word: 1 },
  ];
  // `near` is the word the engine finds nearest, however far from the drawing.
  const on = (decoration: number, near = -1) => {
    const { view } = api({ word: near, decoration: 4 }, words[0]);
    const drawn = { index: 4, decoration, surah: 9, ayah: 1 };
    return Object.assign(view, { decorations: async () => [drawn], words: async () => words });
  };
  const fingers = [at(5, 40)];

  it("names the last word of the ayah whose mark they are on", async () => {
    expect(await textAnchorUnder(on(DECORATION.AYAH_MARK), 187, fingers)).toEqual({
      page: 187,
      ayah: { surah: 9, ayah: 1 },
      index: 2,
      y: 60,
    });
  });

  it("goes by the mark, not a word near it", async () => {
    expect(await textAnchorUnder(on(DECORATION.AYAH_MARK, 7), 187, fingers)).toMatchObject({
      ayah: { surah: 9, ayah: 1 },
      index: 2,
    });
  });

  it("names the first word of the surah whose name they are on", async () => {
    expect(await textAnchorUnder(on(DECORATION.SURAH_NAME), 187, fingers)).toMatchObject({
      ayah: { surah: 9, ayah: 1 },
      index: 1,
    });
  });
});
