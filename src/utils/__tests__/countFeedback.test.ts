import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { COUNT_CHANGE, countFeedback } from "@/utils/countFeedback";

describe("countFeedback", () => {
  it.each([
    { by: 1, left: 5, feel: HAPTIC_FEEDBACK.LIGHT },
    { by: 10, left: 50, feel: HAPTIC_FEEDBACK.HEAVY },
    { by: 1, left: 1, feel: HAPTIC_FEEDBACK.SUCCESS },
    { by: 10, left: 10, feel: HAPTIC_FEEDBACK.SUCCESS },
    { by: 4, left: 4, feel: HAPTIC_FEEDBACK.SUCCESS },
    { by: 10, left: 3, feel: HAPTIC_FEEDBACK.SUCCESS },
    { by: 1, left: 0, feel: HAPTIC_FEEDBACK.SUCCESS },
  ])("adding $by with $left left feels $feel", ({ by, left, feel }) => {
    expect(countFeedback({ kind: COUNT_CHANGE.ADD, by, left })).toBe(feel);
  });

  it("gives an undo its own feel, unlike any count", () => {
    const undo = countFeedback({ kind: COUNT_CHANGE.UNDO });
    const counts = [
      countFeedback({ kind: COUNT_CHANGE.ADD, by: 1, left: 5 }),
      countFeedback({ kind: COUNT_CHANGE.ADD, by: 10, left: 50 }),
      countFeedback({ kind: COUNT_CHANGE.ADD, by: 1, left: 1 }),
    ];
    expect(counts).not.toContain(undo);
  });

  it("moves to another dhikr with the selection tick, by hand or by itself", () => {
    expect(countFeedback({ kind: COUNT_CHANGE.STEP })).toBe(HAPTIC_FEEDBACK.SELECTION);
    expect(countFeedback({ kind: COUNT_CHANGE.AUTO_MOVE })).toBe(HAPTIC_FEEDBACK.SELECTION);
  });
});
