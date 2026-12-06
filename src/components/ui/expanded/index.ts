import { EXPANDED_WIDTH, type ExpandedWidth } from "@/constants/ExpandedWidth";
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";

export { EXPANDED_WIDTH, type ExpandedWidth };

const centred = (maxWidth: ExpandedWidth) =>
  ({ width: "100%", maxWidth, alignSelf: "center" }) as const;

/**
 * Tamagui props that cap a block at `maxWidth` and centre it on an expanded
 * window. Centred, so a right-to-left layout lands in the same place.
 */
export const centredOnExpanded = (maxWidth: ExpandedWidth) =>
  ({ $expanded: centred(maxWidth) }) as const;

/** The same cap as a React Native style, for a view outside Tamagui. */
export const useCentredOnExpanded = (maxWidth: ExpandedWidth) =>
  useDeviceClass() === DEVICE_CLASS.EXPANDED ? centred(maxWidth) : undefined;
