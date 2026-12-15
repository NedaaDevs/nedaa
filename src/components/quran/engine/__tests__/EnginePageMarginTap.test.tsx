import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { State } from "react-native-gesture-handler";

import EnginePageMarginTap, { marginSwipeId } from "@/components/quran/engine/EnginePageMarginTap";
import { DEFAULTS } from "@quran.ws/qvp-react-native";
import { dragGesture, droppedTapGesture, gestureConfig, tapGesture } from "@/test-helpers/pageTap";
import { SWIPE_ROWS } from "@/test-helpers/swipeRows";
import { renderWithTheme } from "@/test-helpers/theme";
import { PAGE_TAP_PART, TAP_MAX_MOVE_PT } from "@/utils/readerGestures";
import { pageTapId } from "@/components/quran/engine/usePageTap";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

const MARGINS = [PAGE_TAP_PART.HEAD, PAGE_TAP_PART.FOOT] as const;
const FAR = DEFAULTS.SWIPE_DISTANCE;

const renderMargin = async (
  part: (typeof MARGINS)[number],
  { zoomed = false, swipes = true } = {}
) => {
  const onTap = jest.fn();
  const onSwipe = jest.fn();
  await renderWithTheme(
    <EnginePageMarginTap
      page={50}
      part={part}
      onTap={onTap}
      onSwipe={swipes ? onSwipe : undefined}
      zoomed={zoomed}>
      <Text>margin</Text>
    </EnginePageMarginTap>
  );
  return { onTap, onSwipe, id: marginSwipeId(50, part) };
};

describe("EnginePageMarginTap", () => {
  it.each(MARGINS)(
    "turns on the %s to the next page on a drag right, back on a drag left",
    async (part) => {
      const { onSwipe, id } = await renderMargin(part);
      // The mushaf reads right to left: a drag to the right is the next page.
      await dragGesture(id, FAR, State.END);
      await dragGesture(id, -FAR, State.END);
      expect(onSwipe.mock.calls).toEqual([[1], [-1]]);
    }
  );

  // The rows of the engine's stated rule, which the band reads in pt or dp.
  it.each(SWIPE_ROWS)("turns on %s by the engine's stated rule", async (_drag, drag, pages) => {
    const { onSwipe, id } = await renderMargin(PAGE_TAP_PART.HEAD);
    await dragGesture(id, drag.dx, State.END, { translationY: drag.dy, velocityX: drag.vx });
    expect(onSwipe.mock.calls).toEqual(pages === 0 ? [] : [[pages]]);
  });

  it.each([
    ["fails", State.FAILED],
    ["is cancelled", State.CANCELLED],
  ] as const)("turns nothing for a drag that %s", async (_how, end) => {
    const { onSwipe, id } = await renderMargin(PAGE_TAP_PART.HEAD);
    await dragGesture(id, FAR * 2, end);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("starts a drag only past a tap's move, and only sideways", async () => {
    const { id } = await renderMargin(PAGE_TAP_PART.FOOT);
    expect(gestureConfig(id)).toMatchObject({
      enabled: true,
      activeOffsetXStart: -TAP_MAX_MOVE_PT,
      activeOffsetXEnd: TAP_MAX_MOVE_PT,
      failOffsetYStart: -TAP_MAX_MOVE_PT,
      failOffsetYEnd: TAP_MAX_MOVE_PT,
    });
  });

  it("takes a drag of one finger only", async () => {
    const { id } = await renderMargin(PAGE_TAP_PART.HEAD);
    expect(gestureConfig(id)).toMatchObject({ maxPointers: 1 });
  });

  it("leaves a zoomed page's drags to the page", async () => {
    const { id } = await renderMargin(PAGE_TAP_PART.HEAD, { zoomed: true });
    expect(gestureConfig(id)).toMatchObject({ enabled: false });
  });

  it("takes no drag without a page to turn", async () => {
    const { id } = await renderMargin(PAGE_TAP_PART.HEAD, { swipes: false });
    expect(gestureConfig(id)).toMatchObject({ enabled: false });
  });

  it("still takes a tap", async () => {
    const { onTap } = await renderMargin(PAGE_TAP_PART.HEAD);
    await tapGesture(pageTapId(50, PAGE_TAP_PART.HEAD));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  // RN's touch on the margin: `fingers` counts every finger on the screen.
  const touchOn = (id: string, type: string, fingers: number, timestamp: number) =>
    fireEvent(screen.getByTestId(id), type, {
      nativeEvent: { touches: Array.from({ length: fingers }, () => ({})), timestamp },
    });
  const tapId = pageTapId(50, PAGE_TAP_PART.HEAD);

  it("leaves no stamps from an earlier touch at a start with another finger down", async () => {
    const { onTap } = await renderMargin(PAGE_TAP_PART.HEAD);
    await touchOn(tapId, "touchStart", 1, 1_000);
    await touchOn(tapId, "touchStart", 2, 2_000);
    await tapGesture(tapId);
    expect(onTap.mock.calls).toEqual([[undefined]]);
  });

  it("drops the stamps of a touch that ends untold", async () => {
    const { onTap } = await renderMargin(PAGE_TAP_PART.HEAD);
    await touchOn(tapId, "touchStart", 1, 1_000);
    await droppedTapGesture(tapId, State.FAILED);
    await tapGesture(tapId);
    expect(onTap.mock.calls).toEqual([[undefined]]);
  });

  it("tells a tap whose lift leaves a finger down elsewhere", async () => {
    const { onTap } = await renderMargin(PAGE_TAP_PART.HEAD);
    await touchOn(tapId, "touchStart", 1, 1_000);
    await tapGesture(tapId);
    expect(onTap).not.toHaveBeenCalled();
    await touchOn(tapId, "touchEnd", 1, 1_100);
    expect(onTap.mock.calls).toEqual([[{ downAt: 1_000, upAt: 1_100 }]]);
  });
});
