import { useTranslation } from "react-i18next";

import type { BookmarkColor } from "@/enums/quran";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { isolateName } from "@/utils/digits";

// A ribbon is called by the name the reader gave it, else by its colour.
export const useRibbonName = () => {
  const { t } = useTranslation();
  const names = useBookmarkStore((s) => s.labels);
  const nameOf = (color: BookmarkColor) => names[color] ?? t(`quran.bookmark.color.${color}`);
  // Inside a sentence the name is isolated, so a Latin name cannot reorder Arabic text.
  const nameInSentence = (color: BookmarkColor) => isolateName(nameOf(color));
  return { nameOf, nameInSentence };
};
