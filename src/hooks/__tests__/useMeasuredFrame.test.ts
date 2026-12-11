import { act, renderHook } from "@testing-library/react-native";
import type { LayoutChangeEvent } from "react-native";

import { useMeasuredFrame } from "@/hooks/useMeasuredFrame";

const layoutEvent = (width: number, height: number) =>
  ({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }) as LayoutChangeEvent;

describe("useMeasuredFrame", () => {
  it("has no frame until the view is laid out", async () => {
    const { result } = await renderHook(() => useMeasuredFrame());
    expect(result.current.frame).toBeNull();
  });

  it.each([
    [0, 0],
    [812, 0],
    [0, 375],
  ])("does not take a %i by %i layout for a size", async (width, height) => {
    const { result } = await renderHook(() => useMeasuredFrame());
    await act(async () => result.current.onLayout(layoutEvent(width, height)));
    expect(result.current.frame).toBeNull();
  });

  it("keeps the measured size through a zero layout", async () => {
    const { result } = await renderHook(() => useMeasuredFrame());
    await act(async () => result.current.onLayout(layoutEvent(812, 375)));
    await act(async () => result.current.onLayout(layoutEvent(0, 0)));
    expect(result.current.frame).toEqual({ width: 812, height: 375 });
  });

  it("takes the laid-out size and keeps it while the size holds", async () => {
    const { result } = await renderHook(() => useMeasuredFrame());
    await act(async () => result.current.onLayout(layoutEvent(812, 375)));
    const first = result.current.frame;
    expect(first).toEqual({ width: 812, height: 375 });
    await act(async () => result.current.onLayout(layoutEvent(812, 375)));
    expect(result.current.frame).toBe(first);
    await act(async () => result.current.onLayout(layoutEvent(375, 812)));
    expect(result.current.frame).toEqual({ width: 375, height: 812 });
  });
});
