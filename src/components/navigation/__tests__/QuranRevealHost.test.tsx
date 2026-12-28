import { act, screen } from "@testing-library/react-native";
import { router, useSegments } from "expo-router";
import { interpolateColor, ReduceMotion, withTiming } from "react-native-reanimated";

import QuranRevealHost from "@/components/navigation/QuranRevealHost";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { QURAN_REVEAL_ID, QURAN_REVEAL_MS } from "@/constants/QuranReveal";
import { useQuranReveal, type QuranReveal } from "@/contexts/QuranRevealContext";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-router", () => ({ router: { navigate: jest.fn() }, useSegments: jest.fn() }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));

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

const lastTiming = () => jest.mocked(withTiming).mock.lastCall;
/** Ends the newest animation, as the UI thread would. */
const finish = () => act(() => lastTiming()?.[2]?.(true));
const fade = (value: number, duration: number) => [
  value,
  { duration, reduceMotion: ReduceMotion.Never },
  expect.any(Function),
];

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

  it("fades in and out when motion is reduced", async () => {
    jest.mocked(useReducedMotion).mockReturnValue(true);
    const view = await renderWithTheme(host());

    await act(() => reveal()?.open());
    expect(lastTiming()).toEqual(fade(1, QURAN_REVEAL_MS.LIFT));
    await finish();
    at("quran");
    await view.rerender(host());
    await act(() => jest.advanceTimersByTime(QURAN_REVEAL_MS.PAGE_WAIT));
    expect(lastTiming()).toEqual(fade(0, QURAN_REVEAL_MS.LIFT));
    await finish();

    await act(() => reveal()?.close());
    expect(lastTiming()).toEqual(fade(1, QURAN_REVEAL_MS.COVER));
    jest.mocked(useReducedMotion).mockReturnValue(false);
  });

  it("lifts off another screen that comes in front while it opens, and opens again", async () => {
    const view = await renderWithTheme(host());
    await act(() => reveal()?.open());
    await act(() => jest.advanceTimersByTime(QURAN_REVEAL_MS.GROW));
    at("quran");
    await view.rerender(host());
    at("index");
    await view.rerender(host());
    expect(lastTiming()).toEqual(fade(0, QURAN_REVEAL_MS.LIFT));
    await finish();

    navigate.mockClear();
    await act(() => reveal()?.open());
    await act(() => jest.advanceTimersByTime(QURAN_REVEAL_MS.GROW));
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
