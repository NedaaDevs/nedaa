import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

// Where the recited line may sit in the view before the page moves, and where
// a move brings its top, as shares of the view's height.
export const FOLLOW_BAND = { TOP: 0.08, BOTTOM: 0.72, REST: 0.2 } as const;

/**
 * The offset that brings the recited line back into the reading band, or null
 * while it is in it. All lengths are points of the scrolled content.
 */
export const followOffset = ({
  top,
  bottom,
  offset,
  view,
  end,
}: {
  top: number;
  bottom: number;
  offset: number;
  view: number;
  end: number;
}): number | null => {
  "worklet";
  if (view <= 0) return null;
  const inBand =
    top >= offset + view * FOLLOW_BAND.TOP && bottom <= offset + view * FOLLOW_BAND.BOTTOM;
  if (inBand) return null;
  const next = Math.min(Math.max(0, end), Math.max(0, top - view * FOLLOW_BAND.REST));
  return Math.abs(next - offset) < 1 ? null : next;
};

/** Whether all of a line is in the view. */
export const showsIn = (
  line: { top: number; bottom: number },
  offset: number,
  view: number
): boolean => {
  "worklet";
  return line.top >= offset && line.bottom <= offset + view;
};

// A finger lifted slower than this, in points a millisecond, leaves the view at rest.
const LIFT_FLINGS_AT = 0.05;

/** Whether a scroll view goes on moving after the finger lifts. */
export const liftFlings = (e: NativeSyntheticEvent<NativeScrollEvent>): boolean =>
  Math.abs(e.nativeEvent.velocity?.y ?? 0) > LIFT_FLINGS_AT;
