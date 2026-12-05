import { useCallback } from "react";
import type { KeyboardEventEasing } from "react-native";
import {
  Easing,
  useAnimatedReaction,
  withSpring,
  withTiming,
  type ReduceMotion,
} from "react-native-reanimated";
import {
  ANIMATION_STATUS,
  KEYBOARD_STATUS,
  useBottomSheetInternal,
  useGestureEventsHandlersDefault,
  type GestureEventHandlerCallbackType,
  type GestureEventsHandlersHookType,
} from "@gorhom/bottom-sheet";

// These run inside gorhom's sheet, where its internal state is in reach.

/** What a hand on the sheet does to the parts gorhom does not move. */
type Hand = {
  /** A hand takes hold of the sheet. */
  take: () => void;
  /** The hand lets go; `closes` when the sheet heads for closed. */
  // `onKeyboard`: gorhom keeps it on a keyboard's spot, not at its detent.
  release: (closes: boolean, onKeyboard: boolean) => void;
};

/** gorhom's pan handlers; `hand` hears where each pan starts and ends. */
export const createSheetGestures = (hand: Hand): GestureEventsHandlersHookType => {
  const useSheetGestures: GestureEventsHandlersHookType = () => {
    const base = useGestureEventsHandlersDefault();
    const {
      animatedAnimationState,
      animatedDetentsState,
      animatedPosition,
      isInTemporaryPosition,
    } = useBottomSheetInternal();
    const { handleOnStart: startPan, handleOnEnd: endPan } = base;

    const handleOnStart = useCallback<GestureEventHandlerCallbackType>(
      (source, payload) => {
        "worklet";
        startPan(source, payload);
        hand.take();
      },
      [startPan]
    );

    // gorhom's end sets off the move it chose, so its target is read after.
    // Under Reduce Motion the move lands inside the end, so none is running.
    const handleOnEnd = useCallback<GestureEventHandlerCallbackType>(
      (source, payload) => {
        "worklet";
        endPan(source, payload);
        const move = animatedAnimationState.get();
        const closed = animatedDetentsState.get().closedDetentPosition;
        const closes =
          move.status === ANIMATION_STATUS.RUNNING
            ? move.nextPosition === closed
            : closed !== undefined && animatedPosition.get() >= closed;
        // A keyboard of no height keeps a temporary spot at the detent itself.
        const at =
          move.status === ANIMATION_STATUS.RUNNING ? move.nextPosition : animatedPosition.get();
        const above =
          at !== undefined && at < (animatedDetentsState.get().highestDetentPosition ?? 0);
        hand.release(closes, isInTemporaryPosition.get() && above);
      },
      [
        endPan,
        animatedAnimationState,
        animatedDetentsState,
        animatedPosition,
        isInTemporaryPosition,
      ]
    );

    return { ...base, handleOnStart, handleOnEnd };
  };
  return useSheetGestures;
};

/** gorhom's spring for a keyboard that reports the system's own curve. */
export const KEYBOARD_SPRING = { damping: 500, stiffness: 1000, mass: 3, overshootClamping: true };

/** gorhom's curve for each keyboard easing, so a value moves with its sheet. */
const KEYBOARD_CURVES: Record<
  KeyboardEventEasing,
  (to: number, duration: number, reduceMotion: ReduceMotion) => number
> = {
  easeIn: (to, duration, reduceMotion) => {
    "worklet";
    return withTiming(to, { duration, easing: Easing.in(Easing.ease), reduceMotion });
  },
  easeOut: (to, duration, reduceMotion) => {
    "worklet";
    return withTiming(to, { duration, easing: Easing.out(Easing.ease), reduceMotion });
  },
  easeInEaseOut: (to, duration, reduceMotion) => {
    "worklet";
    return withTiming(to, { duration, easing: Easing.inOut(Easing.ease), reduceMotion });
  },
  linear: (to, duration, reduceMotion) => {
    "worklet";
    return withTiming(to, { duration, easing: Easing.linear, reduceMotion });
  },
  keyboard: (to, _duration, reduceMotion) => {
    "worklet";
    return withSpring(to, { ...KEYBOARD_SPRING, reduceMotion });
  },
};

/** Moves a value to `to` on the curve gorhom moves the sheet by. */
export const keyboardMotion = (
  to: number,
  { easing, duration }: KeyboardCurve,
  reduceMotion: ReduceMotion
) => {
  "worklet";
  return (KEYBOARD_CURVES[easing] ?? KEYBOARD_CURVES.keyboard)(to, duration, reduceMotion);
};

/** The keyboard's own easing and length, as gorhom hears them. */
export type KeyboardCurve = { easing: KeyboardEventEasing; duration: number };

/** Calls `onChange` as the keyboard shows or hides, with its curve. */
// A keyboard with no height, as an iPad's hardware one, does not count.
export const KeyboardWatch = ({
  onChange,
}: {
  onChange: (shown: boolean, curve: KeyboardCurve) => void;
}) => {
  const { animatedKeyboardState } = useBottomSheetInternal();
  useAnimatedReaction(
    () => {
      const { status, height } = animatedKeyboardState.get();
      return status === KEYBOARD_STATUS.SHOWN && height > 0;
    },
    (shown, before) => {
      if (shown === (before ?? false)) return;
      const { easing, duration } = animatedKeyboardState.get();
      onChange(shown, { easing, duration });
    }
  );
  return null;
};
