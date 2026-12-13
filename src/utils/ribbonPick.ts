import type { BookmarkColor } from "@/enums/quran";
import type { AyahRef } from "@/utils/mushafAddress";

export const RIBBON_PICK = { SET: "set", REMOVE: "remove", ASK_MOVE: "ask-move" } as const;
export type RibbonPick = (typeof RIBBON_PICK)[keyof typeof RIBBON_PICK];

type Placed = AyahRef & { color: BookmarkColor };

// Picking a ribbon for an ayah: take it off here, ask before moving it from
// another ayah, or set it when it is free. Each colour marks one ayah.
export const ribbonPick = (
  bookmarks: readonly Placed[],
  color: BookmarkColor,
  target: AyahRef
): RibbonPick => {
  const at = bookmarks.find((b) => b.color === color);
  if (!at) return RIBBON_PICK.SET;
  return at.surah === target.surah && at.ayah === target.ayah
    ? RIBBON_PICK.REMOVE
    : RIBBON_PICK.ASK_MOVE;
};
