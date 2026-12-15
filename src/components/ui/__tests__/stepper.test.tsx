import { useEffect, useState } from "react";
import { Platform, Text } from "react-native";
import { act, fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { getTokenValue } from "tamagui";

import { RETENTION_SLOP } from "@/components/ui/pressable/retention";
import {
  REPEAT,
  STEPPER_ORIENTATION,
  STEPPER_PART,
  Stepper,
  type StepperOrientation,
} from "@/components/ui/stepper";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { PlatformType } from "@/enums/app";
import { hostNodesIn } from "@/test-helpers/text";
import { ThemeProvider } from "@/test-helpers/theme";

const mockHaptic = jest.fn();
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => mockHaptic }));

const LABEL = "Days to add";
const MIN = 1;
const MAX = 999;

/** Sets the value from outside the Stepper, as another column's clamp does. */
const outside = { set: (_value: number) => {} };

/** Holds the value the way a screen does, and draws it where a test can read it. */
const Harness = ({
  start,
  disabled,
  isRTL = false,
  wrap,
  readerStep,
  orientation,
}: {
  start: number;
  disabled?: boolean;
  isRTL?: boolean;
  wrap?: boolean;
  readerStep?: number;
  orientation?: StepperOrientation;
}) => {
  const [value, setValue] = useState(start);
  useEffect(() => {
    outside.set = setValue;
  }, []);
  return (
    <ThemeProvider isRTL={isRTL}>
      <Stepper
        value={value}
        onChange={setValue}
        min={MIN}
        max={MAX}
        accessibilityLabel={LABEL}
        valueText={`${value} days`}
        disabled={disabled}
        wrap={wrap}
        readerStep={readerStep}
        orientation={orientation}>
        <Text testID="value">{value}</Text>
      </Stepper>
    </ThemeProvider>
  );
};

const shown = () =>
  Number(screen.getByTestId("value", { includeHiddenElements: true }).props.children);
const part = (id: string) => screen.getByTestId(id, { includeHiddenElements: true });
const adjustable = () => screen.getByRole("adjustable", { name: LABEL });

describe("Stepper", () => {
  describe("screen reader", () => {
    afterEach(() => jest.restoreAllMocks());

    it("is one adjustable element that speaks its value", async () => {
      await render(<Harness start={5} />);

      expect(adjustable()).toHaveAccessibilityValue({ min: MIN, max: MAX, now: 5, text: "5 days" });
      // The buttons would be extra stops inside the adjustable element.
      expect(screen.queryAllByRole("button")).toEqual([]);
    });

    it.each([
      [A11Y_ACTION.INCREMENT, 6],
      [A11Y_ACTION.DECREMENT, 4],
    ])("steps once on %s", async (actionName, expected) => {
      await render(<Harness start={5} />);

      await act(() =>
        fireEvent(adjustable(), "accessibilityAction", { nativeEvent: { actionName } })
      );

      expect(shown()).toBe(expected);
    });

    it("stops at the bounds", async () => {
      await render(<Harness start={MAX} />);

      await act(() =>
        fireEvent(adjustable(), "accessibilityAction", {
          nativeEvent: { actionName: A11Y_ACTION.INCREMENT },
        })
      );

      expect(shown()).toBe(MAX);
    });

    it("counts on past any bound when it has no maximum", async () => {
      const onChange = jest.fn();
      await render(
        <ThemeProvider>
          <Stepper
            value={MAX}
            onChange={onChange}
            min={MIN}
            accessibilityLabel={LABEL}
            valueText={`${MAX} days`}>
            <Text>{MAX}</Text>
          </Stepper>
        </ThemeProvider>
      );

      await act(() =>
        fireEvent(adjustable(), "accessibilityAction", {
          nativeEvent: { actionName: A11Y_ACTION.INCREMENT },
        })
      );

      expect(onChange).toHaveBeenCalledWith(MAX + 1);
      expect(adjustable()).toHaveAccessibilityValue({ min: MIN, now: MAX, text: `${MAX} days` });
    });

    it("reports disabled", async () => {
      await render(<Harness start={5} disabled />);

      expect(adjustable()).toBeDisabled();
    });

    it("ignores an adjustment while disabled", async () => {
      await render(<Harness start={5} disabled />);

      await act(() =>
        fireEvent(adjustable(), "accessibilityAction", {
          nativeEvent: { actionName: A11Y_ACTION.INCREMENT },
        })
      );

      expect(shown()).toBe(5);
    });

    // TalkBack needs the actions listed; VoiceOver would read them out in English.
    it.each([
      [PlatformType.ANDROID, [{ name: A11Y_ACTION.INCREMENT }, { name: A11Y_ACTION.DECREMENT }]],
      [PlatformType.IOS, undefined],
    ])("lists its actions on %s as the reader needs", async (os, actions) => {
      jest.replaceProperty(Platform, "OS", os);
      await render(<Harness start={5} />);

      expect(adjustable().props.accessibilityActions).toEqual(actions);
    });
  });

  describe("buttons", () => {
    const BUTTONS = Object.values(STEPPER_PART);

    it.each(BUTTONS)("draws %s as a bordered control on the lifted surface", async (id) => {
      await render(<Harness start={5} />);

      expect(part(id)).toHaveStyle({
        borderTopLeftRadius: getTokenValue("$control", "radius"),
        borderTopWidth: 1,
        borderTopColor: NEDAA_LIGHT.border.hex,
        backgroundColor: NEDAA_LIGHT.surface2.hex,
      });
    });

    it.each([
      [STEPPER_PART.INCREMENT, MAX, STEPPER_PART.DECREMENT],
      [STEPPER_PART.DECREMENT, MIN, STEPPER_PART.INCREMENT],
    ])("dims %s at its end and leaves the other live", async (id, start, other) => {
      await render(<Harness start={start} />);

      expect(part(id)).toHaveStyle({ opacity: 0.4 });
      expect(part(id).props.accessibilityState).toEqual({ disabled: true });
      expect(part(other)).toHaveStyle({ opacity: 1 });
      expect(part(other).props.accessibilityState).toEqual({ disabled: false });
    });

    it.each([MIN, MAX])("leaves both buttons live at %i when the value wraps", async (start) => {
      await render(<Harness start={start} wrap />);

      for (const id of BUTTONS) expect(part(id)).toHaveStyle({ opacity: 1 });
    });

    it.each(BUTTONS)("sets the %s glyph in the text colour", async (id) => {
      await render(<Harness start={5} />);

      const strokes = hostNodesIn(part(id)).map((node) => node.props.stroke);
      expect(strokes.find((stroke) => typeof stroke === "string")).toBe(NEDAA_LIGHT.fg.hex);
    });
  });

  describe("wrapping", () => {
    // A tap on real timers can outlast the hold delay and step twice.
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const tap = (id: string) =>
      userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(part(id));

    it.each([
      [STEPPER_PART.INCREMENT, MAX, MIN],
      [STEPPER_PART.DECREMENT, MIN, MAX],
    ])("%s at the end comes round to the other end", async (id, start, expected) => {
      await render(<Harness start={start} wrap />);

      await tap(id);

      expect(shown()).toBe(expected);
    });

    it.each([
      [A11Y_ACTION.INCREMENT, MAX, MIN],
      [A11Y_ACTION.DECREMENT, MIN, MAX],
    ])("%s at the end comes round for the screen reader", async (actionName, start, expected) => {
      await render(<Harness start={start} wrap />);

      await act(() =>
        fireEvent(adjustable(), "accessibilityAction", { nativeEvent: { actionName } })
      );

      expect(shown()).toBe(expected);
    });

    it.each([
      [A11Y_ACTION.INCREMENT, MAX - 1, MAX],
      [A11Y_ACTION.DECREMENT, MIN + 1, MIN],
    ])(
      "%s by a longer step stops at the end before coming round",
      async (actionName, start, end) => {
        await render(<Harness start={start} wrap readerStep={5} />);

        await act(() =>
          fireEvent(adjustable(), "accessibilityAction", { nativeEvent: { actionName } })
        );

        expect(shown()).toBe(end);
      }
    );

    it("stops at the end without wrap", async () => {
      await render(<Harness start={MAX} />);

      await tap(STEPPER_PART.INCREMENT);

      expect(shown()).toBe(MAX);
    });
  });

  describe("vertical", () => {
    const order = () =>
      hostNodesIn(adjustable())
        .map((node) => node.props.testID)
        .filter((id) => [STEPPER_PART.INCREMENT, "value", STEPPER_PART.DECREMENT].includes(id));

    it("sets increase above the value and decrease below it", async () => {
      await render(<Harness start={5} orientation={STEPPER_ORIENTATION.VERTICAL} />);

      expect(adjustable()).toHaveStyle({ flexDirection: "column" });
      expect(order()).toEqual([STEPPER_PART.INCREMENT, "value", STEPPER_PART.DECREMENT]);
    });

    it("stretches each button across the column at the target height", async () => {
      await render(<Harness start={5} orientation={STEPPER_ORIENTATION.VERTICAL} />);

      for (const id of Object.values(STEPPER_PART)) {
        expect(part(id)).toHaveStyle({
          alignSelf: "stretch",
          minHeight: getTokenValue("$target", "size"),
        });
      }
    });

    it("keeps decrease first in a row", async () => {
      await render(<Harness start={5} />);

      expect(order()).toEqual([STEPPER_PART.DECREMENT, "value", STEPPER_PART.INCREMENT]);
    });
  });

  describe("press and hold", () => {
    beforeEach(() => {
      jest.useFakeTimers();
      mockHaptic.mockClear();
    });
    afterEach(() => jest.useRealTimers());

    const pressIn = (id: string) => act(() => fireEvent(part(id), "pressIn"));
    const pressOut = (id: string) => act(() => fireEvent(part(id), "pressOut"));
    const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

    const hold = async (id: string, ms: number) => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.longPress(part(id), { duration: ms });
    };

    it("steps once on a tap", async () => {
      await render(<Harness start={5} />);

      await userEvent
        .setup({ advanceTimers: jest.advanceTimersByTime })
        .press(part(STEPPER_PART.INCREMENT));

      expect(shown()).toBe(6);
    });

    // A held button is deliberate after the first second, so it counts faster.
    it("counts faster in its second second than its first", async () => {
      const second = 1000;
      await render(<Harness start={MIN} />);
      await pressIn(STEPPER_PART.INCREMENT);
      const start = shown();

      await wait(second);
      const afterFirst = shown();
      await wait(second);
      await pressOut(STEPPER_PART.INCREMENT);

      expect(shown() - afterFirst).toBeGreaterThan(afterFirst - start);
    });

    it("stops counting when released", async () => {
      await render(<Harness start={MIN} />);
      await hold(STEPPER_PART.INCREMENT, 100);
      const released = shown();

      await wait(2000);

      expect(shown()).toBe(released);
    });

    // The move reports the view under the finger, as Android does, not the button.
    it("stops counting when the finger slides off the button", async () => {
      const size = 44;
      const at = { x: 100, y: 300 };
      await render(<Harness start={MIN} />);
      const button = part(STEPPER_PART.INCREMENT);
      await act(() =>
        fireEvent(button, "layout", { nativeEvent: { layout: { width: size, height: size } } })
      );
      await act(() =>
        fireEvent(button, "responderGrant", {
          nativeEvent: {
            pageX: at.x + size / 2,
            pageY: at.y + size / 2,
            locationX: size / 2,
            locationY: size / 2,
          },
        })
      );
      await pressIn(STEPPER_PART.INCREMENT);

      await act(() =>
        fireEvent(button, "responderMove", {
          nativeEvent: {
            pageX: at.x + size / 2,
            pageY: at.y - RETENTION_SLOP - 1,
            locationX: 2,
            locationY: 2,
          },
        })
      );
      const leftAt = shown();
      await wait(2000);

      expect(shown()).toBe(leftAt);
    });

    it("steps on from a value set from outside during a hold", async () => {
      await render(<Harness start={10} />);
      await pressIn(STEPPER_PART.INCREMENT);
      expect(shown()).toBe(11);

      await act(() => outside.set(3));
      await wait(REPEAT.SLOW_MS);
      await pressOut(STEPPER_PART.INCREMENT);

      expect(shown()).toBe(4);
    });

    it("holds at the floor", async () => {
      await render(<Harness start={MIN + 1} />);

      await hold(STEPPER_PART.DECREMENT, 800);

      expect(shown()).toBe(MIN);
    });

    it("ignores a press while disabled", async () => {
      await render(<Harness start={5} disabled />);

      await hold(STEPPER_PART.INCREMENT, 800);

      expect(shown()).toBe(5);
      expect(mockHaptic).not.toHaveBeenCalled();
    });

    // Disabling mid-hold must stop the count, and re-enabling must not resume it.
    it("stops when disabled mid-hold and stays stopped after release", async () => {
      const { rerender } = await render(<Harness start={5} />);
      await pressIn(STEPPER_PART.INCREMENT);
      await rerender(<Harness start={5} disabled />);
      const disabledAt = shown();

      await wait(800);
      expect(shown()).toBe(disabledAt);

      await pressOut(STEPPER_PART.INCREMENT);
      await rerender(<Harness start={5} />);
      await wait(800);
      expect(shown()).toBe(disabledAt);
    });
  });

  it("draws no frame round the buttons and the value", async () => {
    await render(<Harness start={5} />);

    expect(adjustable()).not.toHaveStyle({ borderTopWidth: 1 });
    expect(adjustable()).not.toHaveStyle({ paddingTop: getTokenValue("$inline", "space") });
    expect(adjustable()).toHaveStyle({ gap: getTokenValue("$tight", "space") });
  });

  it.each([false, true])(
    "puts decrease before increase in reading order (rtl: %s)",
    async (isRTL) => {
      await render(<Harness start={5} isRTL={isRTL} />);

      const ids = screen
        .getAllByTestId(new RegExp(Object.values(STEPPER_PART).join("|")), {
          includeHiddenElements: true,
        })
        .map((node) => node.props.testID);

      expect(ids).toEqual([STEPPER_PART.DECREMENT, STEPPER_PART.INCREMENT]);
    }
  );
});
