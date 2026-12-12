import { HAPTIC_FEEDBACK } from "@/constants/Haptics";

/** What a count change is, for the feel it plays. */
export const COUNT_CHANGE = {
  ADD: "add",
  UNDO: "undo",
  /** A move to another dhikr by hand. */
  STEP: "step",
  /** The session's own move after the last repeat. */
  AUTO_MOVE: "autoMove",
} as const;

export type CountChange =
  | { kind: typeof COUNT_CHANGE.ADD; by: number; left: number }
  | {
      kind: typeof COUNT_CHANGE.UNDO | typeof COUNT_CHANGE.STEP | typeof COUNT_CHANGE.AUTO_MOVE;
    };

/** The feels a count change can play. */
export type CountFeel =
  | typeof HAPTIC_FEEDBACK.LIGHT
  | typeof HAPTIC_FEEDBACK.HEAVY
  | typeof HAPTIC_FEEDBACK.SUCCESS
  | typeof HAPTIC_FEEDBACK.RIGID
  | typeof HAPTIC_FEEDBACK.SELECTION;

/**
 * The one feel for a count change, shared by every reader and Focus: the
 * repeat that finishes a dhikr is success alone, by a tap or a hold.
 */
export const countFeedback = (change: CountChange): CountFeel => {
  switch (change.kind) {
    case COUNT_CHANGE.ADD:
      if (change.by >= change.left) return HAPTIC_FEEDBACK.SUCCESS;
      return change.by > 1 ? HAPTIC_FEEDBACK.HEAVY : HAPTIC_FEEDBACK.LIGHT;
    case COUNT_CHANGE.UNDO:
      return HAPTIC_FEEDBACK.RIGID;
    case COUNT_CHANGE.STEP:
    case COUNT_CHANGE.AUTO_MOVE:
      return HAPTIC_FEEDBACK.SELECTION;
    default: {
      const unhandled: never = change;
      throw new Error(`unhandled count change: ${String(unhandled)}`);
    }
  }
};
