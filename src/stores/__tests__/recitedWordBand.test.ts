import { act, renderHook } from "@testing-library/react-native";

import { holdBandUnderInk, useBandUnderInk } from "@/stores/recitedWordBand";

describe("a coloured recited word drawn over its band", () => {
  it("shows while any page holds it, and a release counts once", async () => {
    const { result } = await renderHook(() => useBandUnderInk());
    expect(result.current).toBe(false);

    const first = await act(async () => holdBandUnderInk());
    const second = await act(async () => holdBandUnderInk());
    expect(result.current).toBe(true);

    await act(async () => {
      first();
      first();
    });
    expect(result.current).toBe(true);

    await act(async () => second());
    expect(result.current).toBe(false);
  });
});
