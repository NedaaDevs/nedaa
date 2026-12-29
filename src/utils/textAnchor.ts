import type { AyahRef } from "@/utils/mushafAddress";

/** The word under the reader's fingers, and how far down the screen it is. */
export type TextAnchor = {
  page: number;
  ayah: AyahRef;
  // The word's place in its ayah, from 1.
  index: number;
  y: number;
};

/** The scroll that shows a line's middle at a height on the screen. */
export const anchorOffset = ({ top, bottom }: { top: number; bottom: number }, y: number) =>
  Math.max(0, (top + bottom) / 2 - y);
