import { act, renderHook } from "@testing-library/react-native";
import type { TextInstance, TextLayoutEvent } from "react-native";

import { useRecitedLine } from "@/components/quran/useRecitedLine";

const SURAH = 112;
const TOP = 50;
const ayahs = [{ surahNumber: SURAH, ayahNumber: 1, text: "قل هو الله أحد" }] as never;
const at = { surah: SURAH, ayah: 1 };
let mockTop = TOP;
const block = {
  measureInWindow: (done: (...box: number[]) => void) => done(0, mockTop, 300, 80),
} as unknown as TextInstance;
const layout = {
  nativeEvent: {
    lines: [
      { text: "قل هو", y: 0, height: 40 },
      { text: "الله أحد", y: 40, height: 40 },
    ],
  },
} as unknown as TextLayoutEvent;

type Props = { at: typeof at | null; word: number };
const setUp = async (initial: Props) => {
  const onLine = jest.fn();
  let renders = 0;
  const view = await renderHook(
    (props: Props) => {
      renders += 1;
      return useRecitedLine({ ayahs, onLine, ...props });
    },
    { initialProps: initial }
  );
  view.result.current.blockRef(SURAH)(block);
  return { ...view, onLine, renders: () => renders };
};

beforeEach(() => {
  mockTop = TOP;
});

describe("useRecitedLine", () => {
  it("finds the line again after a scroll, until the word moves on", async () => {
    const { result, rerender, onLine } = await setUp({ at, word: 1 });
    await act(async () => result.current.onBlockLayout(SURAH)(layout));
    const lookAgain = onLine.mock.lastCall[1];
    const seen = jest.fn();
    mockTop = TOP - 30;
    lookAgain(seen);
    expect(seen).toHaveBeenLastCalledWith({ top: TOP - 30, bottom: TOP + 10 });
    await rerender({ at, word: 3 });
    lookAgain(seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("tells the word's line once the text is laid out", async () => {
    const { result, onLine } = await setUp({ at, word: 3 });
    expect(onLine).not.toHaveBeenCalled();
    await act(async () => result.current.onBlockLayout(SURAH)(layout));
    expect(onLine).toHaveBeenLastCalledWith(
      { top: TOP + 40, bottom: TOP + 80 },
      expect.any(Function)
    );
  });

  it("draws nothing again for a layout with no recitation on it", async () => {
    const { result, renders } = await setUp({ at: null, word: 1 });
    const before = renders();
    await act(async () => result.current.onBlockLayout(SURAH)(layout));
    expect(renders()).toBe(before);
  });

  it("uses the layout from before the recitation began", async () => {
    const { result, rerender, onLine } = await setUp({ at: null, word: 1 });
    await act(async () => result.current.onBlockLayout(SURAH)(layout));
    await rerender({ at, word: 1 });
    expect(onLine).toHaveBeenLastCalledWith({ top: TOP, bottom: TOP + 40 }, expect.any(Function));
  });
});
