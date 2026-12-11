import { act, fireEvent, screen } from "@testing-library/react-native";
import { ScrollView, StyleSheet, Text } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import EnginePageScroller, {
  ENGINE_PAGE_SCROLLER,
  ENGINE_PAGE_SCROLL_GESTURE,
} from "@/components/quran/engine/EnginePageScroller";
import { renderWithTheme } from "@/test-helpers/theme";

// A fling lands where it would come to rest: the end it was heading for.
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("@/test-helpers/reanimatedMock"),
  withDecay: ({ velocity, clamp }: { velocity: number; clamp: [number, number] }) =>
    velocity > 0 ? clamp[1] : clamp[0],
}));

let mockScreenReader = false;
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: () => mockScreenReader }));

const WINDOW = 700;
const PAGE = 950;
const FURTHEST = PAGE - WINDOW;

const height = (h: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 500, height: h } } });
const scroller = () => screen.getByTestId(ENGINE_PAGE_SCROLLER);
const pages = () => scroller().children[0] as ReturnType<typeof scroller>;
// How far the pages have moved up under the window.
const scrolled = () => {
  const [{ translateY }] = StyleSheet.flatten(pages().props.style).transform as [
    { translateY: number },
  ];
  return -translateY;
};

const renderScroller = async (current = true, locked = false) => {
  const view = await renderWithTheme(
    <EnginePageScroller current={current} locked={locked}>
      <Text>page</Text>
    </EnginePageScroller>
  );
  await fireEvent(scroller(), "layout", height(WINDOW));
  await fireEvent(pages(), "layout", height(PAGE));
  return view;
};

const drag = (steps: Record<string, unknown>[]) =>
  act(() => fireGestureHandler(getByGestureTestId(ENGINE_PAGE_SCROLL_GESTURE), steps));
// A slow drag: the finger stops before it lifts.
const dragBy = (translationY: number) =>
  drag([
    { state: State.BEGAN },
    { state: State.ACTIVE, translationY: 0 },
    { state: State.ACTIVE, translationY },
    { state: State.END, translationY, velocityY: 0 },
  ]);

beforeEach(() => {
  mockScreenReader = false;
});

describe("EnginePageScroller", () => {
  it("starts at the top of the page", async () => {
    await renderScroller();
    expect(scrolled()).toBe(0);
  });

  it("moves the pages with an upward drag", async () => {
    await renderScroller();
    await dragBy(-100);
    expect(scrolled()).toBe(100);
  });

  it("stops at the foot of the page and at its top", async () => {
    await renderScroller();
    await dragBy(-2000);
    expect(scrolled()).toBe(FURTHEST);
    await dragBy(2000);
    expect(scrolled()).toBe(0);
  });

  it("carries a flick on to the foot of the page", async () => {
    await renderScroller();
    await drag([
      { state: State.BEGAN },
      { state: State.ACTIVE, translationY: -40 },
      { state: State.END, translationY: -40, velocityY: -900 },
    ]);
    expect(scrolled()).toBe(FURTHEST);
  });

  it("goes back to the top once its pages leave the screen", async () => {
    const view = await renderScroller();
    await dragBy(-100);
    await view.rerender(
      <EnginePageScroller current={false}>
        <Text>page</Text>
      </EnginePageScroller>
    );
    expect(scrolled()).toBe(0);
  });

  it("leaves the drag to a zoomed page, and scrolls again once it is back at its size", async () => {
    const view = await renderScroller(true, true);
    await dragBy(-100);
    expect(scrolled()).toBe(0);
    await view.rerender(
      <EnginePageScroller current>
        <Text>page</Text>
      </EnginePageScroller>
    );
    await dragBy(-100);
    expect(scrolled()).toBe(100);
  });

  it("gives a screen reader a plain scroll view its own gestures can scroll", async () => {
    mockScreenReader = true;
    await renderWithTheme(
      <EnginePageScroller current>
        <Text>page</Text>
      </EnginePageScroller>
    );
    expect(scroller().type).toBe("RCTScrollView");
  });

  it("takes a screen reader's scroll view back to the top once its pages leave the screen", async () => {
    mockScreenReader = true;
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    const view = await renderWithTheme(
      <EnginePageScroller current>
        <Text>page</Text>
      </EnginePageScroller>
    );
    expect(scrollTo).not.toHaveBeenCalled();
    await view.rerender(
      <EnginePageScroller current={false}>
        <Text>page</Text>
      </EnginePageScroller>
    );
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    scrollTo.mockRestore();
  });

  it("holds a screen reader's scroll view still under a zoomed page", async () => {
    mockScreenReader = true;
    await renderWithTheme(
      <EnginePageScroller current locked>
        <Text>page</Text>
      </EnginePageScroller>
    );
    expect(scroller()).toHaveProp("scrollEnabled", false);
  });
});
