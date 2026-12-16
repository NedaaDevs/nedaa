import { EXPANDED_WIDTH, type ExpandedWidth } from "@/constants/ExpandedWidth";

export { EXPANDED_WIDTH, type ExpandedWidth };

/**
 * Caps a block at `maxWidth` and centres it; a narrower window leaves it full width.
 * Spreads on a Tamagui view or a React Native style. A block with side margins needs
 * them on a parent, because its width is the parent's.
 */
export const centredAt = (maxWidth: number) =>
  ({ width: "100%", maxWidth, alignSelf: "center" }) as const;
