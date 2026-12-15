import type { TFunction } from "i18next";
import { useSyncExternalStore } from "react";
import { useShallow } from "zustand/react/shallow";

import { getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { EngineData } from "@/services/quran-engine/engineData";
import { useBookmarkStore, type Bookmark } from "@/stores/quranBookmarks";
import { localizedSurahName } from "@/utils/surahName";

// The engine's own page of a bookmark; the saved page where it has no atlas.
const enginePageOf = (b: Bookmark) => getEnginePageIndex()?.pageOf(b.surah, b.ayah) ?? b.page;

// One page's bookmarks, as the store's own entries: a page renders again only
// when one of its own bookmarks or the installed data changes.
export const usePageBookmarks = (page: number): Bookmark[] => {
  // The atlas comes with the installed data version.
  useSyncExternalStore(EngineData.subscribe, () => EngineData.snapshot().dataVersion);
  return useBookmarkStore(useShallow((s) => s.bookmarks.filter((b) => enginePageOf(b) === page)));
};

// One sentence naming a page's bookmarked ayahs in reading order; null for
// none. Each ayah takes its surah's name when the page's bookmarks span two.
export const pageBookmarksLabel = (bookmarks: readonly Bookmark[], t: TFunction): string | null => {
  if (bookmarks.length === 0) return null;
  const sorted = [...bookmarks].sort((a, b) => a.surah - b.surah || a.ayah - b.ayah);
  const spansSurahs = sorted.some((b) => b.surah !== sorted[0].surah);
  const ayahs = sorted.map((b) =>
    spansSurahs
      ? t("a11y.quran.ayahOfSurah", { ayah: b.ayah, surah: localizedSurahName(b.surah) })
      : String(b.ayah)
  );
  return t(spansSurahs ? "a11y.quran.pageBookmarksSurahs" : "a11y.quran.pageBookmarks", {
    count: ayahs.length,
    ayahs: ayahs.slice(0, -1).join(t("common.listSeparator")),
    last: ayahs[ayahs.length - 1],
  });
};
