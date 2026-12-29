import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import {
  PageTextSizeContext,
  usePageTextSize,
  useTextAnchor,
} from "@/components/quran/engine/PageTextSizeContext";
import { LANDING_READY_CAP_MS } from "@/constants/QuranEngine";
import type { TextAnchor } from "@/utils/textAnchor";

const anchor: TextAnchor = { page: 42, ayah: { surah: 2, ayah: 255 }, index: 3, y: 400 };

// The reader starts under the status bar; the pages place a word from there.
const READER_TOP = 62;
const readerTop = async () => READER_TOP;
const placed = { ...anchor, y: anchor.y - READER_TOP };

const sizeHook = async () => {
  const onStep = jest.fn();
  const size = (await renderHook(() => usePageTextSize(1, onStep, readerTop))).result.current;
  const opens = async (page: number) => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PageTextSizeContext value={size}>{children}</PageTextSizeContext>
    );
    return renderHook(() => useTextAnchor(page), { wrapper });
  };
  const lands = (page: number, found: TextAnchor | null) =>
    act(async () => size.touch(page, Promise.resolve(found)));
  return { size, onStep, opens, lands };
};

it("hands the word under the fingers to the view the new size opens, once", async () => {
  const { size, onStep, opens, lands } = await sizeHook();
  await lands(42, anchor);
  size.report(42, 2);
  expect(onStep).toHaveBeenCalledWith(42, 2);
  expect((await opens(42)).result.current.anchor).toEqual(placed);
  expect((await opens(42)).result.current.anchor).toBeNull();
});

it("is not held again by the new view's own report of its size", async () => {
  const { size, opens, lands } = await sizeHook();
  await lands(42, anchor);
  size.report(42, 2);
  await opens(42);
  size.report(42, 2);
  expect((await opens(42)).result.current.anchor).toBeNull();
});

it("holds nothing while the size stays, or for another page", async () => {
  const { size, opens, lands } = await sizeHook();
  await lands(42, anchor);
  expect((await opens(42)).result.current.anchor).toBeNull();
  size.report(42, 2);
  expect((await opens(43)).result.current.anchor).toBeNull();
  expect((await opens(42)).result.current.anchor).toEqual(placed);
});

it("forgets the last touch's word as fingers land again", async () => {
  const { size, opens, lands } = await sizeHook();
  await lands(42, anchor);
  await lands(42, null);
  size.report(42, 2);
  expect((await opens(42)).result.current.anchor).toBeNull();
});

it("drops a word found after a newer touch", async () => {
  const { size, opens, lands } = await sizeHook();
  const late = Promise.withResolvers<TextAnchor | null>();
  size.touch(42, late.promise);
  await lands(42, null);
  await act(async () => late.resolve(anchor));
  size.report(42, 2);
  expect((await opens(42)).result.current.anchor).toBeNull();
});

it("keeps a word found after a step's report for the pinch's next step", async () => {
  const hook = await renderHook(
    ({ step }: { step: number }) => usePageTextSize(step, jest.fn(), readerTop),
    {
      initialProps: { step: 1 },
    }
  );
  const late = Promise.withResolvers<TextAnchor | null>();
  hook.result.current.touch(42, late.promise);
  hook.result.current.report(42, 2);
  await hook.rerender({ step: 2 });
  await act(async () => late.resolve(anchor));

  // The new view's own report leaves the word for the step to come.
  hook.result.current.report(42, 2);
  expect(hook.result.current.anchorOn(42)).toBeNull();
  hook.result.current.report(42, 3);
  expect(hook.result.current.anchorOn(42)).toEqual(placed);
});

it("takes no size from a page the fingers are not on", async () => {
  const { size, onStep, lands } = await sizeHook();
  await lands(42, anchor);
  size.report(43, 2);
  expect(onStep).not.toHaveBeenCalled();
});

describe("a view opened on a word", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("stays hidden until the word is placed", async () => {
    const { size, opens, lands } = await sizeHook();
    await lands(42, anchor);
    size.report(42, 2);
    const { result } = await opens(42);
    expect(result.current.hidden).toEqual({ opacity: 0 });
    await act(async () => result.current.release());
    expect(result.current.hidden).toBeNull();
  });

  it("shows anyway when the word's line never comes", async () => {
    const { size, opens, lands } = await sizeHook();
    await lands(42, anchor);
    size.report(42, 2);
    const { result } = await opens(42);
    await act(async () => jest.advanceTimersByTime(LANDING_READY_CAP_MS));
    expect(result.current.hidden).toBeNull();
    expect(result.current.anchor).toBeNull();
  });
});

it("shows a view opened on no word at once", async () => {
  const { opens } = await sizeHook();
  expect((await opens(42)).result.current.hidden).toBeNull();
});
