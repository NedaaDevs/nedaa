import { act, renderHook } from "@testing-library/react-native";

import { PAGE_SCROLLS, inkAt, usePageInk } from "@/components/quran/engine/hide/pageInk";

describe("usePageInk", () => {
  it("waits for every page in view, then takes the lowest ink", async () => {
    const { result, rerender } = await renderHook(
      ({ shown }: { shown: readonly number[] }) => usePageInk(shown),
      { initialProps: { shown: [50, 51] } }
    );
    expect(result.current.inkBottom).toBeNull();

    await act(() => result.current.report(50, inkAt(800)));
    expect(result.current.inkBottom).toBeNull();
    await act(() => result.current.report(51, inkAt(812)));
    expect(result.current.inkBottom).toBe(812);

    await rerender({ shown: [50] });
    expect(result.current.inkBottom).toBe(800);
  });

  it("forgets a page that stops reporting", async () => {
    const { result } = await renderHook(() => usePageInk([50]));
    await act(() => result.current.report(50, inkAt(800)));
    await act(() => result.current.report(50, null));
    expect(result.current.inkBottom).toBeNull();
  });

  it("needs no ink from a page that scrolls", async () => {
    const { result } = await renderHook(() => usePageInk([50, 51]));
    expect(result.current.scrolls).toBe(false);
    await act(() => result.current.report(51, PAGE_SCROLLS));
    expect(result.current.scrolls).toBe(true);
    expect(result.current.inkBottom).toBeNull();
  });

  it("stops scrolling when the page leaves", async () => {
    const { result } = await renderHook(() => usePageInk([50]));
    await act(() => result.current.report(50, PAGE_SCROLLS));
    await act(() => result.current.report(50, null));
    expect(result.current.scrolls).toBe(false);
  });
});
