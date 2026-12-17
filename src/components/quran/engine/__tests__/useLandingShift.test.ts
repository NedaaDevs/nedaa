import type { QvpPageViewHandle } from "@quran.ws/qvp-react-native";
import { renderHook, waitFor } from "@testing-library/react-native";

import { useLandingShift } from "@/components/quran/engine/useLandingShift";
import type { AyahRow } from "@/utils/ayahElements";
import type { AyahRef } from "@/utils/mushafAddress";

jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));

// A page whose lines sit 52 pt apart from 40 pt down, ten words a line.
const LINE_TOP = 40;
const LINE_STEP = 52;
const wordBox = (word: number) => {
  const y0 = LINE_TOP + Math.floor(word / 10) * LINE_STEP;
  return { x0: 300, y0, x1: 340, y1: y0 + 40 };
};
type Header = { surah: number; x0: number; y0: number; x1: number; y1: number };

const pageView = (rows: AyahRow[], headers: Header[] = []) => ({
  ayahs: jest.fn(async () => rows),
  surahHeadersView: jest.fn(async () => headers),
  wordBoundsView: jest.fn(async (word: number) => wordBox(word)),
});

const shiftOf = async (api: ReturnType<typeof pageView>, ayah: AyahRef) => {
  const onShift = jest.fn();
  const viewRef = { current: api as unknown as QvpPageViewHandle };
  renderHook(() => useLandingShift({ viewRef, page: 9, loadedPage: 9, ayah, onShift }));
  await waitFor(() => expect(onShift).toHaveBeenCalled());
  return onShift.mock.calls;
};

describe("useLandingShift", () => {
  it("measures from the page's first line whatever order the engine lists its rows in", async () => {
    const rows = [
      { surah: 2, ayah: 20, firstWord: 40, nWords: 10 },
      { surah: 2, ayah: 19, firstWord: 0, nWords: 40 },
    ];
    expect(await shiftOf(pageView(rows), { surah: 2, ayah: 20 })).toEqual([[4 * LINE_STEP]]);
  });

  it("reports no shift for an ayah the page does not hold", async () => {
    const rows = [{ surah: 2, ayah: 19, firstWord: 0, nWords: 40 }];
    expect(await shiftOf(pageView(rows), { surah: 2, ayah: 25 })).toEqual([[null]]);
  });

  it("reports no shift when the engine cannot answer", async () => {
    const api = pageView([]);
    api.ayahs.mockRejectedValue(new Error("page gone"));
    expect(await shiftOf(api, { surah: 2, ayah: 20 })).toEqual([[null]]);
  });

  it("lands a surah's first ayah on the name the engine draws for it", async () => {
    const rows = [
      { surah: 2, ayah: 286, firstWord: 0, nWords: 20 },
      { surah: 3, ayah: 1, firstWord: 20, nWords: 10 },
    ];
    const headers = [{ surah: 3, x0: 20, y0: 160, x1: 380, y1: 200 }];
    expect(await shiftOf(pageView(rows, headers), { surah: 3, ayah: 1 })).toEqual([
      [160 - LINE_TOP],
    ]);
  });

  it("drops an answer that comes after the page leaves", async () => {
    let answer: (rows: AyahRow[]) => void = () => {};
    const api = pageView([]);
    api.ayahs.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const onShift = jest.fn();
    const viewRef = { current: api as unknown as QvpPageViewHandle };
    const { unmount } = await renderHook(() =>
      useLandingShift({ viewRef, page: 9, loadedPage: 9, ayah: { surah: 2, ayah: 19 }, onShift })
    );
    await waitFor(() => expect(api.ayahs).toHaveBeenCalled());
    await unmount();
    answer([{ surah: 2, ayah: 19, firstWord: 0, nWords: 40 }]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onShift).not.toHaveBeenCalled();
  });

  it("asks nothing before the page is laid out", async () => {
    const api = pageView([{ surah: 2, ayah: 19, firstWord: 0, nWords: 40 }]);
    const onShift = jest.fn();
    const viewRef = { current: api as unknown as QvpPageViewHandle };
    renderHook(() =>
      useLandingShift({ viewRef, page: 9, loadedPage: 8, ayah: { surah: 2, ayah: 19 }, onShift })
    );
    expect(api.ayahs).not.toHaveBeenCalled();
    expect(onShift).not.toHaveBeenCalled();
  });
});
