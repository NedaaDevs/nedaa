// Drags and the pages each turns, by the engine's swipe rule; a suite that
// imports this mocks @quran.ws/qvp-react-native with the qvp mock.
import { DEFAULTS } from "@quran.ws/qvp-react-native";

import type { SwipeDrag } from "@/utils/engineSwipe";

const { SWIPE_AXIS_RATIO: RATIO, SWIPE_DISTANCE: FAR, SWIPE_VELOCITY: FAST } = DEFAULTS;

export const SWIPE_ROWS: readonly (readonly [string, SwipeDrag, number])[] = [
  ["a slow drag the turn's length", { dx: FAR, dy: 0, vx: 0 }, 1],
  ["a slow drag back the turn's length", { dx: -FAR, dy: 0, vx: 0 }, -1],
  ["a slow drag just short of it", { dx: FAR - 1, dy: 0, vx: 0 }, 0],
  ["a short fast flick", { dx: FAR * 0.75, dy: 0, vx: FAST }, 1],
  ["a short fast flick back", { dx: -FAR * 0.75, dy: 0, vx: -FAST }, -1],
  ["a short flick just too slow", { dx: FAR * 0.75, dy: 0, vx: FAST - 1 }, 0],
  ["a far drag that ends steeply down", { dx: FAR * 1.25, dy: FAR * 1.5, vx: 0 }, 0],
  ["a far drag just sideways enough", { dx: FAR * RATIO, dy: FAR, vx: 0 }, 1],
  ["a fast flick with no sideways move", { dx: 0, dy: 0, vx: FAST }, 0],
];
