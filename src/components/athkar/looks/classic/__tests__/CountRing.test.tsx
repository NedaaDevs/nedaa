import { screen, userEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { COUNT_RING_PART, CountRing } from "@/components/athkar/looks/classic/CountRing";
import { CLASSIC_RING, type ClassicRing } from "@/components/athkar/session/readerRoom";
import { ringDiameter } from "@/components/ui/ring";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { TextSize } from "@/enums/app";
import { usePreferencesStore } from "@/stores/preferences";
import { renderWithTheme } from "@/test-helpers/theme";

const LABEL = "Count";
const CIRCLE = "RNSVGCircle";

type Options = {
  count?: number;
  target?: number;
  disabled?: boolean;
  held?: boolean;
  size?: ClassicRing;
  onPress?: () => void;
};

const renderRing = ({
  count = 1,
  target = 3,
  disabled = false,
  held = false,
  size = CLASSIC_RING.FULL,
  onPress = jest.fn(),
}: Options) =>
  renderWithTheme(
    <CountRing
      count={count}
      target={target}
      countText={String(count)}
      targetText={String(target)}
      ofTarget={`of ${target}`}
      size={size}
      valueText={`${count} / ${target}`}
      disabled={disabled}
      held={held}
      hint="Tap to count"
      accessibilityLabel={LABEL}
      onPress={onPress}
    />
  );

/** The share of the circumference the arc paints. */
const drawnFraction = () => {
  const [, arc] = screen.container.queryAll((node) => node.type === CIRCLE);
  return 1 - arc.props.strokeDashoffset / arc.props.strokeDasharray[0];
};

/** How many digit slots hold the number's width. The reader skips them. */
const reservedDigits = () =>
  screen.getAllByTestId(COUNT_RING_PART.DIGIT_SIZER, { includeHiddenElements: true }).length;

const ring = () => screen.getByRole("button", { name: LABEL });
/** How solid the ring is drawn; 1 when the style names no opacity. */
const ringOpacity = () => StyleSheet.flatten(ring().props.style).opacity ?? 1;

describe("CountRing", () => {
  it("draws the target under the count, inside the ring", async () => {
    await renderRing({ count: 2, target: 33 });
    expect(screen.getByText("of 33")).toBeOnTheScreen();
    expect(ring()).toContainElement(screen.getByText("of 33"));
  });

  it("gives its press's meaning to a screen reader, not to a line under it", async () => {
    await renderRing({});
    expect(ring()).toHaveProp("accessibilityHint", "Tap to count");
    expect(screen.queryByText("Tap to count")).toBeNull();
  });

  it.each(Object.values(CLASSIC_RING))("draws the %s ring at its diameter", async (size) => {
    await renderRing({ size });
    expect(StyleSheet.flatten(ring().props.style).width).toBe(ringDiameter(size));
  });

  describe("at a larger text size", () => {
    afterEach(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));

    const sizes = Object.values(TextSize).flatMap((textSize) =>
      Object.values(CLASSIC_RING).map((size) => ({ textSize, size }))
    );

    it.each(sizes)(
      "holds the count and the target inside the $size ring at the $textSize text size",
      async ({ textSize, size }) => {
        usePreferencesStore.setState({ textSize });
        await renderRing({ count: 2, target: 33, size });
        const lineOf = (text: string) => {
          const [shown] = screen.getAllByText(text).slice(-1);
          return StyleSheet.flatten(shown.props.style).lineHeight as number;
        };
        // The stroke as drawn, inside the ring's diameter.
        const [track] = screen.container.queryAll((node) => node.type === CIRCLE);
        const stroke = Number(track.props.strokeWidth);
        expect(stroke).toBeGreaterThan(0);
        const inner = StyleSheet.flatten(ring().props.style).width - 2 * stroke;
        expect(lineOf("2") + lineOf("of 33")).toBeLessThanOrEqual(inner);
      }
    );

    it("grows the ring with the text", async () => {
      usePreferencesStore.setState({ textSize: TextSize.MAX });
      await renderRing({ size: CLASSIC_RING.COMPACT });
      expect(StyleSheet.flatten(ring().props.style).width).toBe(
        ringDiameter(CLASSIC_RING.COMPACT) * TEXT_SIZE_MULTIPLIERS[TextSize.MAX]
      );
    });
  });

  it("counts on a press", async () => {
    const onPress = jest.fn();
    await renderRing({ onPress });
    await userEvent.press(screen.getByRole("button", { name: LABEL }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("tells the reader the count and the target", async () => {
    await renderRing({ count: 2, target: 3 });
    expect(screen.getByRole("button", { name: LABEL })).toHaveAccessibilityValue({ text: "2 / 3" });
  });

  it("closes the ring at the target", async () => {
    await renderRing({ count: 1, target: 1 });
    expect(drawnFraction()).toBeCloseTo(1);
  });

  it("draws a third of the ring at one of three", async () => {
    await renderRing({ count: 1, target: 3 });
    expect(drawnFraction()).toBeCloseTo(1 / 3);
  });

  it.each([1, 99, 100])("holds the target's width at count %s", async (count) => {
    await renderRing({ count, target: 100 });
    expect(reservedDigits()).toBe(3);
  });

  it("does not count while disabled, and says so", async () => {
    const onPress = jest.fn();
    await renderRing({ disabled: true, onPress });
    const ring = screen.getByRole("button", { name: LABEL });
    await userEvent.press(ring);
    expect(onPress).not.toHaveBeenCalled();
    expect(ring).toBeDisabled();
  });

  it("does not count while held, and keeps its look", async () => {
    const onPress = jest.fn();
    await renderRing({ onPress });
    const idle = ringOpacity();
    await renderRing({ held: true, onPress });
    await userEvent.press(ring());
    expect(onPress).not.toHaveBeenCalled();
    expect(ring()).toBeDisabled();
    expect(ringOpacity()).toBe(idle);
  });

  it("dims while disabled", async () => {
    await renderRing({});
    const idle = ringOpacity();
    await renderRing({ disabled: true });
    expect(ringOpacity()).toBeLessThan(idle);
  });
});
