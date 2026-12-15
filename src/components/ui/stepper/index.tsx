import { useEffect, useEffectEvent, useState, type ReactNode, type Ref } from "react";
import { type AccessibilityActionEvent, type ViewInstance } from "react-native";
import { ChevronDown, ChevronUp, Minus, Plus } from "lucide-react-native";
import { getTokenValue } from "tamagui";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { VStack } from "@/components/ui/vstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { usePressRetention } from "@/components/ui/pressable/retention";
import { A11Y_ACTION, adjustActions, HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";

/** Repeat delays while held: slow at first, faster once the hold is clearly deliberate. */
export const REPEAT = { SLOW_MS: 200, FAST_MS: 100, SLOW_STEPS: 5 } as const;

/** The width the two buttons and the gaps beside the value take, for a caller sizing the row. */
export const stepperButtonsWidth = () =>
  2 * (getTokenValue("$target", "size") + getTokenValue("$tight", "space"));

/** Test ids for the two buttons, which the screen reader does not see. */
export const STEPPER_PART = {
  DECREMENT: "stepper-decrement",
  INCREMENT: "stepper-increment",
} as const;

/** A row of minus, value, plus; or a column of up, value, down. */
export const STEPPER_ORIENTATION = { HORIZONTAL: "horizontal", VERTICAL: "vertical" } as const;
export type StepperOrientation = (typeof STEPPER_ORIENTATION)[keyof typeof STEPPER_ORIENTATION];

const DIRECTION = { DOWN: -1, UP: 1 } as const;
type Direction = (typeof DIRECTION)[keyof typeof DIRECTION];

type Props = {
  value: number;
  onChange: (next: number) => void;
  min: number;
  /** No upper bound when unset. */
  max?: number;
  /** Names the value for the screen reader. */
  accessibilityLabel: string;
  /** The value as a screen reader should say it, e.g. "5 days". */
  valueText: string;
  disabled?: boolean;
  /** The value as drawn between the buttons. */
  children: ReactNode;
  /** The adjustable element, for moving reader focus to it. */
  ref?: Ref<ViewInstance>;
  /** Steps past either end come round to the other; needs `max`. */
  wrap?: boolean;
  /** How far one screen-reader swipe moves; the buttons move by 1. */
  readerStep?: number;
  orientation?: StepperOrientation;
};

export const Stepper = ({
  value,
  onChange,
  min,
  max,
  accessibilityLabel,
  valueText,
  disabled,
  children,
  ref,
  wrap = false,
  readerStep = 1,
  orientation = STEPPER_ORIENTATION.HORIZONTAL,
}: Props) => {
  const vertical = orientation === STEPPER_ORIENTATION.VERTICAL;
  const [held, setHeld] = useState<Direction | null>(null);
  const haptic = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  const retention = usePressRetention(() => setHeld(null));

  // Returns where it landed, so a hold counts on from there without waiting for a render.
  const advance = (from: number, direction: Direction, by = 1) => {
    const stepped = from + direction * by;
    // Only a step from an end comes round; a longer step that overshoots stops at the end.
    const wrapped =
      !wrap || max === undefined
        ? stepped
        : stepped > max && from === max
          ? min
          : stepped < min && from === min
            ? max
            : stepped;
    const next = Math.min(max ?? Infinity, Math.max(min, wrapped));
    if (next !== from) onChange(next);
    return next;
  };
  const advanceHeld = useEffectEvent(advance);
  const currentValue = useEffectEvent(() => value);

  useEffect(() => {
    if (held === null || disabled) return;
    let before = currentValue();
    let current = advanceHeld(before, held);
    let repeats = 0;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(
        () => {
          // The shown value is the last step, or the one before it if the render
          // lags; anything else was set from outside, and the count goes on from it.
          const shown = currentValue();
          before = shown === current || shown === before ? current : shown;
          current = advanceHeld(before, held);
          repeats += 1;
          schedule();
        },
        repeats < REPEAT.SLOW_STEPS ? REPEAT.SLOW_MS : REPEAT.FAST_MS
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, [held, disabled]);

  const handleAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (disabled) return;
    if (nativeEvent.actionName === A11Y_ACTION.INCREMENT) advance(value, DIRECTION.UP, readerStep);
    if (nativeEvent.actionName === A11Y_ACTION.DECREMENT) {
      advance(value, DIRECTION.DOWN, readerStep);
    }
  };

  // A button at its end dims and does nothing, unless the value wraps.
  const atEnd = (direction: Direction) =>
    !wrap && (direction === DIRECTION.UP ? max !== undefined && value >= max : value <= min);

  // Press-in is gated, press-out never is, so a hold always ends with the finger.
  const button = (direction: Direction, glyph: typeof Minus, testID: string) => {
    const off = Boolean(disabled) || atEnd(direction);
    return (
      <Pressable
        {...HIDDEN_FROM_READER}
        testID={testID}
        accessibilityState={{ disabled: off }}
        onPressIn={
          off
            ? undefined
            : () => {
                haptic();
                setHeld(direction);
              }
        }
        onPressOut={() => setHeld(null)}
        {...retention}
        opacity={off ? 0.4 : 1}
        backgroundColor="$surface2"
        borderWidth={1}
        borderColor="$border"
        borderRadius="$control"
        alignItems="center"
        justifyContent="center"
        {...(vertical && { alignSelf: "stretch", minHeight: "$target" })}>
        <Box pointerEvents="none">
          <Icon as={glyph} size="md" color="$fg" />
        </Box>
      </Pressable>
    );
  };

  const Line = vertical ? VStack : HStack;
  const increase = button(DIRECTION.UP, vertical ? ChevronUp : Plus, STEPPER_PART.INCREMENT);
  const decrease = button(DIRECTION.DOWN, vertical ? ChevronDown : Minus, STEPPER_PART.DECREMENT);

  return (
    <Line
      ref={ref}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value, text: valueText }}
      accessibilityActions={adjustActions()}
      onAccessibilityAction={handleAccessibilityAction}
      accessibilityState={{ disabled: Boolean(disabled) }}
      alignItems={vertical ? "stretch" : "center"}
      spacing="tight">
      {vertical ? increase : decrease}
      <Box flex={vertical ? undefined : 1} alignItems="center">
        {children}
      </Box>
      {vertical ? decrease : increase}
    </Line>
  );
};
