import { useEffect, useRef } from "react";

import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useHaptic } from "@/hooks/useHaptic";
import {
  COUNT_CHANGE,
  countFeedback,
  type CountChange,
  type CountFeel,
} from "@/utils/countFeedback";

/** Where a count is made: the reader, or Focus pushed over it. */
export const COUNT_SURFACE = {
  READER: "reader",
  FOCUS: "focus",
} as const;

export type CountSurface = (typeof COUNT_SURFACE)[keyof typeof COUNT_SURFACE];

// The reader stays mounted under Focus: while Focus is open, it alone ticks.
let focusOpen = 0;

/**
 * Plays the feel for a count change, and ticks as the session's own move
 * lands: `arrivals` counts those moves, so a move by hand never ticks twice.
 */
export const useCountFeedback = (arrivals: number, surface: CountSurface) => {
  const feels: Record<CountFeel, () => Promise<void>> = {
    [HAPTIC_FEEDBACK.LIGHT]: useHaptic(HAPTIC_FEEDBACK.LIGHT),
    [HAPTIC_FEEDBACK.HEAVY]: useHaptic(HAPTIC_FEEDBACK.HEAVY),
    [HAPTIC_FEEDBACK.SUCCESS]: useHaptic(HAPTIC_FEEDBACK.SUCCESS),
    [HAPTIC_FEEDBACK.RIGID]: useHaptic(HAPTIC_FEEDBACK.RIGID),
    [HAPTIC_FEEDBACK.SELECTION]: useHaptic(HAPTIC_FEEDBACK.SELECTION),
  };
  const arrive = feels[countFeedback({ kind: COUNT_CHANGE.AUTO_MOVE })];

  useEffect(() => {
    if (surface !== COUNT_SURFACE.FOCUS) return;
    focusOpen += 1;
    return () => {
      focusOpen -= 1;
    };
  }, [surface]);

  const heard = useRef(arrivals);
  useEffect(() => {
    if (heard.current === arrivals) return;
    heard.current = arrivals;
    if (surface === COUNT_SURFACE.FOCUS || focusOpen === 0) void arrive();
  }, [arrivals, surface, arrive]);

  return (change: CountChange) => void feels[countFeedback(change)]();
};
