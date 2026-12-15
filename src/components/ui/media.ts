import { getTokenValue, useMedia } from "tamagui";

/** Whether the window is short: Tamagui's `short` media query, defined once in
 * tamagui.config.ts. Read on the first frame from the window's size. */
export const useShortWindow = (): boolean => useMedia().short;

/** A space token's value in points, for a layout sum that must match the gap
 * the token draws. */
export const spaceValue = (token: Parameters<typeof getTokenValue>[0]): number =>
  getTokenValue(token, "space");

/** A size token's value in points, for a size drawn outside Tamagui. */
export const sizeValue = (token: Parameters<typeof getTokenValue>[0]): number =>
  getTokenValue(token, "size");
