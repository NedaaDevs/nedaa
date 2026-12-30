import { act, fireEvent, screen } from "@testing-library/react-native";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { GestureDetector, State } from "react-native-gesture-handler";
import { cancelAnimation } from "react-native-reanimated";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import EnginePageScroller, {
  ENGINE_PAGE_SCROLLER,
  ENGINE_PAGE_SCROLL_GESTURE,
  SCROLL_DRAG,
  ScrollClaim,
  scrollClaimFor,
} from "@/components/quran/engine/EnginePageScroller";
import { SheetContext } from "@/components/quran/engine/PageTurnContext";
import { useAyahPress } from "@/components/quran/engine/sheet/useAyahPress";
import { QuranTheme } from "@/enums/quran";
import { longPressPage } from "@/test-helpers/ayahPress";
import { engineHit, qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";

// A fling lands where it would come to rest: the end it was heading for. While
// `hold` is set it stays under way instead, where the finger lifted, until
// finishFling lands it; cancelAnimation on its value stops it, as in reanimated.
type MockValue = { get: () => number; set: (next: number) => void };
const mockFling = {
  hold: false,
  value: null as MockValue | null,
  running: null as { value: MockValue; end: number; done?: (finished: boolean) => void } | null,
};
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("@/test-helpers/reanimatedMock"),
  cancelAnimation: jest.fn((value: MockValue) => {
    mockFling.value = value;
    const { running } = mockFling;
    if (running?.value !== value) return;
    mockFling.running = null;
    running.done?.(false);
  }),
  withDecay: (
    { velocity, clamp }: { velocity: number; clamp: [number, number] },
    done?: (finished: boolean) => void
  ) => {
    const end = velocity > 0 ? clamp[1] : clamp[0];
    if (!mockFling.hold || !mockFling.value) return end;
    mockFling.running = { value: mockFling.value, end, done };
    return mockFling.value.get();
  },
}));
const finishFling = () =>
  act(() => {
    const fling = mockFling.running;
    mockFling.running = null;
    fling?.value.set(fling.end);
    fling?.done?.(true);
  });

jest.mock("react-native-worklets", () => ({
  scheduleOnUI: (run: () => void) => run(),
  scheduleOnRN: (run: (...args: unknown[]) => void, ...args: unknown[]) => run(...args),
}));
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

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

// The pages, slid this share of a turn away from the middle of the screen.
const slidTo = (away: number) => (
  <SheetContext value={{ unit: 1, position: { get: () => 1 + away } as never }}>
    <EnginePageScroller>
      <Text>page</Text>
    </EnginePageScroller>
  </SheetContext>
);

const renderScroller = async (locked = false, footRoom = 0) => {
  const view = await renderWithTheme(
    <EnginePageScroller locked={locked} footRoom={footRoom}>
      <Text>page</Text>
    </EnginePageScroller>
  );
  await fireEvent(scroller(), "layout", height(WINDOW));
  await fireEvent(pages(), "layout", height(PAGE + footRoom));
  return view;
};

const drag = (steps: Record<string, unknown>[]) =>
  act(() => fireGestureHandler(getByGestureTestId(ENGINE_PAGE_SCROLL_GESTURE), steps));
// A slow drag: the finger stops before it lifts.
const dragBy = (translationY: number, velocityY = 0) =>
  drag([
    { state: State.BEGAN },
    { state: State.ACTIVE, translationY: 0 },
    { state: State.ACTIVE, translationY },
    { state: State.END, translationY, velocityY },
  ]);

beforeEach(() => {
  mockScreenReader = false;
  mockFling.hold = false;
  mockFling.running = null;
  jest.mocked(cancelAnimation).mockClear();
});

describe("a page that follows the recited line", () => {
  type Shown = {
    line?: { top: number; bottom: number } | null;
    openAt?: { y: number; lands?: boolean } | null;
    position?: { get: () => number };
  };
  const at = ({ line = null, openAt = null, position = { get: () => 1 } }: Shown) => (
    <SheetContext value={{ unit: 1, position: position as never }}>
      <EnginePageScroller followLine={line} openAt={openAt}>
        <Text>page</Text>
      </EnginePageScroller>
    </SheetContext>
  );
  const render = async (shown: Shown) => {
    const view = await renderWithTheme(at(shown));
    await fireEvent(scroller(), "layout", height(WINDOW));
    await fireEvent(pages(), "layout", height(PAGE));
    return (next: Shown) => view.rerender(at(next));
  };
  const LOW = { top: 700, bottom: 740 };
  const LOWER = { top: 800, bottom: 840 };

  it("moves to a line below the window", async () => {
    await render({ line: LOW });
    expect(scrolled()).toBe(FURTHEST);
  });

  it("stays where a drag left it while the line is out of view", async () => {
    const show = await render({});
    await dragBy(-20);
    await show({ line: LOWER });
    expect(scrolled()).toBe(20);
  });

  it("follows again once the line shows", async () => {
    const show = await render({});
    await dragBy(-60);
    await show({ line: { top: 650, bottom: 690 } });
    expect(scrolled()).toBe(FURTHEST);
  });

  it("follows the next line after a drag that brought the last one into view", async () => {
    const show = await render({});
    await dragBy(-20);
    await show({ line: LOWER });
    await dragBy(-180);
    expect(scrolled()).toBe(200);
    await show({ line: { top: 910, bottom: 940 } });
    expect(scrolled()).toBe(FURTHEST);
  });

  it("holds after a flick that carried the line out of the window", async () => {
    mockFling.hold = true;
    const show = await render({ line: { top: 100, bottom: 140 } });
    await dragBy(-20, -900);
    await finishFling();
    await show({ line: { top: 150, bottom: 190 } });
    expect(scrolled()).toBe(FURTHEST);
  });

  it("follows the next line after a flick that came to rest on the last one", async () => {
    mockFling.hold = true;
    const show = await render({});
    await dragBy(-20, -900);
    await show({ line: LOWER });
    await finishFling();
    await show({ line: { top: 10, bottom: 40 } });
    expect(scrolled()).toBe(0);
  });

  it("follows again after it has left the screen", async () => {
    const show = await render({});
    await dragBy(-20);
    await show({ position: { get: () => 2 } });
    await show({ line: LOWER });
    expect(scrolled()).toBe(FURTHEST);
  });

  it("opens where it is told, unless the reader moved it first", async () => {
    const show = await render({});
    await show({ openAt: { y: 100 } });
    expect(scrolled()).toBe(100);
    await dragBy(-20);
    await show({ openAt: { y: 50 } });
    expect(scrolled()).toBe(120);
  });

  it("goes to a landing after a drag", async () => {
    const show = await render({});
    await dragBy(-20);
    await show({ openAt: { y: 100, lands: true } });
    expect(scrolled()).toBe(100);
  });
});

// A straight drag from where the finger went down, in steps of a quarter point:
// what the scroll does first, and how far the finger had gone by then.
const STEP = 0.25;
const firstClaim = (degrees: number, upTo: number) => {
  const rad = (degrees * Math.PI) / 180;
  for (let d = STEP; d <= upTo; d += STEP) {
    const claim = scrollClaimFor(d * Math.cos(rad), -d * Math.sin(rad));
    if (claim !== ScrollClaim.WAIT) return { claim, at: d };
  }
  return { claim: ScrollClaim.WAIT, at: upTo };
};
// The engine's own drag starts at 10 pt (UIKit's pan); the scroll must be first.
const ENGINE_DRAG = 10;
const DRIFTING_TAP = 6;

describe("which drags the scroll takes", () => {
  it.each([
    ["straight up", 90, ScrollClaim.SCROLL],
    ["60 degrees", 60, ScrollClaim.SCROLL],
    ["45 degrees, a diagonal page turn", 45, ScrollClaim.LEAVE],
    ["30 degrees", 30, ScrollClaim.LEAVE],
    ["sideways, a page turn", 0, ScrollClaim.LEAVE],
  ])("%s: %s", (_, degrees, claim) => {
    const first = firstClaim(degrees, 40);
    expect(first.claim).toBe(claim);
    if (claim === ScrollClaim.SCROLL) expect(first.at).toBeLessThan(ENGINE_DRAG);
  });

  it.each([0, 30, 45, 60, 90])(
    "leaves a tap that drifts 6 pt at %s degrees to the page",
    (degrees) => {
      expect(firstClaim(degrees, DRIFTING_TAP).claim).not.toBe(ScrollClaim.SCROLL);
    }
  );

  it("sets the gesture's own thresholds from the same pair", async () => {
    await renderScroller();
    const { config } = getByGestureTestId(ENGINE_PAGE_SCROLL_GESTURE) as unknown as {
      config: Record<string, number>;
    };
    expect(config).toMatchObject({
      activeOffsetYStart: -SCROLL_DRAG.STARTS_AT,
      activeOffsetYEnd: SCROLL_DRAG.STARTS_AT,
      failOffsetXStart: -SCROLL_DRAG.SIDEWAYS,
      failOffsetXEnd: SCROLL_DRAG.SIDEWAYS,
    });
  });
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

  it("moves the pages from where the scroll takes the drag, without a jump", async () => {
    await renderScroller();
    await drag([
      { state: State.BEGAN },
      { state: State.ACTIVE, translationY: -SCROLL_DRAG.STARTS_AT },
      { state: State.ACTIVE, translationY: -SCROLL_DRAG.STARTS_AT - 100 },
      { state: State.END, translationY: -SCROLL_DRAG.STARTS_AT - 100, velocityY: 0 },
    ]);
    expect(scrolled()).toBe(100);
  });

  it("stops a running fling as soon as a finger comes down", async () => {
    await renderScroller();
    await drag([{ state: State.BEGAN }, { state: State.FAILED }]);
    expect(cancelAnimation).toHaveBeenCalled();
  });

  describe("a fling under way", () => {
    const fling = () =>
      drag([
        { state: State.BEGAN },
        { state: State.ACTIVE, translationY: 0 },
        { state: State.ACTIVE, translationY: -40 },
        { state: State.END, translationY: -40, velocityY: -900 },
      ]);

    beforeEach(() => {
      mockFling.hold = true;
    });

    it("carries the pages on while the scroll is free", async () => {
      await renderScroller();
      await fling();
      expect(scrolled()).toBe(40);
      await finishFling();
      expect(scrolled()).toBe(FURTHEST);
    });

    it("stops where it has got to when a pinch locks the scroll", async () => {
      const view = await renderScroller();
      await fling();
      await view.rerender(
        <EnginePageScroller locked>
          <Text>page</Text>
        </EnginePageScroller>
      );
      await finishFling();
      expect(scrolled()).toBe(40);
    });
  });

  it("starts no fling when a pinch or the page takes the drag over", async () => {
    await renderScroller();
    await drag([
      { state: State.BEGAN },
      { state: State.ACTIVE, translationY: 0 },
      { state: State.ACTIVE, translationY: -40 },
      { state: State.CANCELLED, translationY: -40, velocityY: -900 },
    ]);
    expect(scrolled()).toBe(40);
  });

  it("brings the foot of the last page to rest above the home indicator", async () => {
    const room = 34;
    await renderScroller(false, room);
    expect(StyleSheet.flatten(pages().props.style)).toMatchObject({ paddingBottom: room });
    await dragBy(-2000);
    expect(scrolled()).toBe(FURTHEST + room);
  });

  it("goes back to the top once its pages leave the screen", async () => {
    const view = await renderWithTheme(slidTo(0));
    await fireEvent(scroller(), "layout", height(WINDOW));
    await fireEvent(pages(), "layout", height(PAGE));
    await dragBy(-100);
    // Half out, it still stands where the reader left it.
    await view.rerender(slidTo(0.5));
    expect(scrolled()).toBe(100);
    await view.rerender(slidTo(1));
    expect(scrolled()).toBe(0);
  });

  it("leaves the drag to a zoomed page, and scrolls again once it is back at its size", async () => {
    const view = await renderScroller(true);
    await dragBy(-100);
    expect(scrolled()).toBe(0);
    await view.rerender(
      <EnginePageScroller>
        <Text>page</Text>
      </EnginePageScroller>
    );
    await dragBy(-100);
    expect(scrolled()).toBe(100);
  });

  it("gives a screen reader a plain scroll view its own gestures can scroll", async () => {
    mockScreenReader = true;
    await renderWithTheme(
      <EnginePageScroller footRoom={34}>
        <Text>page</Text>
      </EnginePageScroller>
    );
    expect(scroller()).toHaveProp("scrollEnabled", true);
    expect(scroller()).toHaveProp("contentContainerStyle", { paddingBottom: 34 });
    expect(() => getByGestureTestId(ENGINE_PAGE_SCROLL_GESTURE)).toThrow();
  });

  it("takes a screen reader's scroll view back to the top once its pages leave the screen", async () => {
    mockScreenReader = true;
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    const view = await renderWithTheme(slidTo(0));
    expect(scrollTo).not.toHaveBeenCalled();
    await view.rerender(slidTo(1));
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    scrollTo.mockRestore();
  });

  describe("a screen reader's scroll view", () => {
    let scrollTo: jest.SpyInstance;
    beforeEach(() => {
      mockScreenReader = true;
      scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    });
    afterEach(() => scrollTo.mockRestore());

    type Shown = Pick<React.ComponentProps<typeof EnginePageScroller>, "openAt" | "followLine">;
    const at = (shown: Shown) => (
      <EnginePageScroller {...shown}>
        <Text>page</Text>
      </EnginePageScroller>
    );
    const render = async (shown: Shown = {}) => {
      const view = await renderWithTheme(at(shown));
      await fireEvent(scroller(), "layout", height(WINDOW));
      await fireEvent(scroller(), "contentSizeChange", 500, PAGE);
      return (next: Shown) => view.rerender(at(next));
    };
    const moveTo = (event: string, y: number, velocity = 0) =>
      fireEvent(scroller(), event, {
        nativeEvent: { contentOffset: { x: 0, y }, velocity: { x: 0, y: velocity } },
      });

    it("opens where it is told", async () => {
      const show = await render();
      await show({ openAt: { y: 120, lands: true } });
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 120, animated: false });
    });

    it("moves to the recited line", async () => {
      const show = await render();
      await show({ followLine: { top: 700, bottom: 740 } });
      expect(scrollTo).toHaveBeenLastCalledWith({ y: FURTHEST, animated: true });
    });

    it("leaves a line in the reading band where it is", async () => {
      const show = await render();
      await moveTo("scroll", 200);
      await show({ followLine: { top: 400, bottom: 440 } });
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it("holds the follow from a drag until the line shows again", async () => {
      const show = await render();
      await moveTo("scrollBeginDrag", 0);
      await moveTo("scroll", 20);
      await moveTo("scrollEndDrag", 20);
      await show({ followLine: { top: 800, bottom: 840 } });
      expect(scrollTo).not.toHaveBeenCalled();
      await moveTo("scroll", 200);
      await moveTo("momentumScrollEnd", 200);
      await show({ followLine: { top: 850, bottom: 890 } });
      expect(scrollTo).toHaveBeenLastCalledWith({ y: FURTHEST, animated: true });
    });
  });

  it("holds a screen reader's scroll view still under a zoomed page", async () => {
    mockScreenReader = true;
    await renderWithTheme(
      <EnginePageScroller locked>
        <Text>page</Text>
      </EnginePageScroller>
    );
    expect(scroller()).toHaveProp("scrollEnabled", false);
  });
});

// The page under the scroller: its ayah press, which shows when it opens.
const OPENED = "opened";
const PressablePage = () => {
  const press = useAyahPress({
    page: 7,
    viewRef: { current: qvpApi as never },
    quranTheme: QuranTheme.LIGHT,
    enabled: true,
  });
  return (
    <GestureDetector gesture={press.gesture}>
      <View>{press.press ? <Text>{OPENED}</Text> : null}</View>
    </GestureDetector>
  );
};

describe("an ayah press under the scroller", () => {
  const underScroller = (locked = false) => (
    <EnginePageScroller locked={locked}>
      <PressablePage />
    </EnginePageScroller>
  );
  type Handlers = Record<"onBegin" | "onStart" | "onUpdate" | "onFinalize", (e: object) => void>;
  // The scroll's own steps, called one by one, so a press can land between them.
  const scroll = () =>
    (getByGestureTestId(ENGINE_PAGE_SCROLL_GESTURE) as unknown as { handlers: Handlers }).handlers;

  beforeEach(async () => {
    resetQvpApi();
    qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
    await renderWithTheme(underScroller());
    await fireEvent(scroller(), "layout", height(WINDOW));
    await fireEvent(pages(), "layout", height(PAGE));
  });

  it("opens nothing for a touch that scrolled, then held still", async () => {
    await act(() => {
      scroll().onBegin({});
      scroll().onStart({ translationY: -SCROLL_DRAG.STARTS_AT });
      scroll().onUpdate({ translationY: -200 });
    });
    await longPressPage(7);
    expect(screen.queryByText(OPENED)).toBeNull();
    await act(() => scroll().onFinalize({}));
  });

  it("opens nothing when the finger that scrolled lifts as the press lands", async () => {
    await act(() => {
      scroll().onBegin({});
      scroll().onStart({ translationY: -SCROLL_DRAG.STARTS_AT });
      scroll().onFinalize({});
    });
    await longPressPage(7);
    expect(screen.queryByText(OPENED)).toBeNull();
  });

  it("opens on a zoomed page, where the scroll takes no touch", async () => {
    await act(() => {
      scroll().onBegin({});
      scroll().onStart({ translationY: -SCROLL_DRAG.STARTS_AT });
      scroll().onFinalize({});
    });
    await screen.rerender(underScroller(true));
    await longPressPage(7);
    expect(screen.getByText(OPENED)).toBeOnTheScreen();
  });

  it("opens for a still press", async () => {
    await act(() => scroll().onBegin({}));
    await longPressPage(7);
    expect(screen.getByText(OPENED)).toBeOnTheScreen();
  });

  it("opens for a press in a new touch after an earlier scroll", async () => {
    await act(() => {
      scroll().onBegin({});
      scroll().onStart({ translationY: -SCROLL_DRAG.STARTS_AT });
      scroll().onFinalize({});
      scroll().onBegin({});
    });
    await longPressPage(7);
    expect(screen.getByText(OPENED)).toBeOnTheScreen();
  });
});
