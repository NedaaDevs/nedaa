import { DEFAULTS } from "@quran.ws/qvp-react-native";

/** A released drag: how far it went each way, and how fast sideways. */
export type SwipeDrag = { dx: number; dy: number; vx: number };

// The values the engine's iOS header states, kept for a release build whose
// engine lacks one: the band then turns as that header says.
const STATED = { SWIPE_AXIS_RATIO: 1.5, SWIPE_DISTANCE: 40, SWIPE_VELOCITY: 500 } as const;

export type SwipeKey = keyof typeof STATED;

/** One of the engine's swipe values. A missing one throws in a dev build. */
export const swipeValue = (
  defaults: Readonly<Record<string, number | undefined>>,
  key: SwipeKey,
  dev: boolean = __DEV__
): number => {
  const value = defaults[key];
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (dev) throw new Error(`The engine's DEFAULTS.${key} is ${String(value)}`);
  return STATED[key];
};

const RATIO = swipeValue(DEFAULTS, "SWIPE_AXIS_RATIO");
const FAR = swipeValue(DEFAULTS, "SWIPE_DISTANCE");
const FAST = swipeValue(DEFAULTS, "SWIPE_VELOCITY");

// The engine's stated swipe rule: more sideways than down by its axis ratio,
// and either far or fast enough. Pages in reading order, 0 for no turn.
export const swipePages = ({ dx, dy, vx }: SwipeDrag): number => {
  "worklet";
  if (dx === 0 || Math.abs(dx) < RATIO * Math.abs(dy)) return 0;
  if (Math.abs(dx) < FAR && Math.abs(vx) < FAST) return 0;
  // A flick back the way it came puts the page back.
  if (Math.abs(vx) >= FAST && Math.sign(vx) !== Math.sign(dx)) return 0;
  // The mushaf reads right to left, so a drag to the right is the next page.
  return dx > 0 ? 1 : -1;
};
