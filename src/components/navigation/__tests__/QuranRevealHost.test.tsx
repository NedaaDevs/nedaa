import { act, screen } from "@testing-library/react-native";
import { router, useSegments } from "expo-router";
import { interpolateColor } from "react-native-reanimated";

import QuranRevealHost from "@/components/navigation/QuranRevealHost";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { QURAN_REVEAL_ID, QURAN_REVEAL_MS } from "@/constants/QuranReveal";
import { useQuranReveal, type QuranReveal } from "@/contexts/QuranRevealContext";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-router", () => ({ router: { navigate: jest.fn() }, useSegments: jest.fn() }));

const navigate = jest.mocked(router.navigate);
const at = (tab: string) =>
  jest
    .mocked(useSegments)
    .mockReturnValue(["(tabs)", tab] as unknown as ReturnType<typeof useSegments>);

const seen = jest.fn<void, [QuranReveal | null]>();
const reveal = () => seen.mock.lastCall?.[0];
const Grab = () => {
  seen(useQuranReveal());
  return null;
};
const host = () => (
  <QuranRevealHost>
    <Grab />
  </QuranRevealHost>
);

beforeEach(() => {
  jest.useFakeTimers();
  navigate.mockClear();
  at("index");
});
afterEach(() => jest.useRealTimers());

const OPAQUE = /^#[0-9A-F]{6}$/i;

describe("QuranRevealHost", () => {
  it("opens the reader a frame after the press", async () => {
    await renderWithTheme(host());
    await act(() => reveal()?.open({ x: 10, y: 20 }));
    await act(() => jest.advanceTimersByTime(QURAN_REVEAL_MS.GROW));
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(BACK_DESTINATION.QURAN.href);
  });

  it("opens once for two quick presses", async () => {
    await renderWithTheme(host());
    await act(() => reveal()?.open());
    await act(() => reveal()?.open());
    await act(() => jest.advanceTimersByTime(QURAN_REVEAL_MS.GROW));
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a press while the reader is in front, and off it for back", async () => {
    at("quran");
    const view = await renderWithTheme(host());
    await act(() => reveal()?.open());
    at("index");
    await view.rerender(host());
    await act(() => reveal()?.close());
    await act(() => jest.runOnlyPendingTimers());
    expect(navigate).not.toHaveBeenCalled();
  });

  it("stays out of reach of touches and of a screen reader", async () => {
    await renderWithTheme(host());
    const paper = screen.getByTestId(QURAN_REVEAL_ID, { includeHiddenElements: true });
    expect(paper).toHaveProp("pointerEvents", "none");
    expect(paper).toHaveProp("accessibilityElementsHidden", true);
  });

  it("turns from the tab's pill to paper, with nothing showing through either", async () => {
    await renderWithTheme(host());
    const [, sizes, colours] = jest.mocked(interpolateColor).mock.lastCall ?? [];
    expect(sizes?.[1]).toBe(1);
    expect(colours).toEqual([expect.stringMatching(OPAQUE), expect.stringMatching(OPAQUE)]);
    expect(colours?.[0]).not.toBe(colours?.[1]);
  });
});
