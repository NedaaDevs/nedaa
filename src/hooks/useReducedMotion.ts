import { AccessibilityInfo } from "react-native";

import { A11Y_FLAG_EVENT } from "@/constants/Accessibility";
import {
  accessibilityFlagNow,
  primeAccessibilityFlag,
  useAccessibilityFlag,
} from "@/hooks/useAccessibilityFlag";

const read = () => AccessibilityInfo.isReduceMotionEnabled();

// Known before the first screen mounts, so no first frame animates by mistake.
primeAccessibilityFlag(read, A11Y_FLAG_EVENT.REDUCE_MOTION);

export const useReducedMotion = (): boolean =>
  useAccessibilityFlag(read, A11Y_FLAG_EVENT.REDUCE_MOTION);

/** The setting as last reported; undefined before the device's first answer. */
export const reducedMotionNow = (): boolean | undefined =>
  accessibilityFlagNow(A11Y_FLAG_EVENT.REDUCE_MOTION);
