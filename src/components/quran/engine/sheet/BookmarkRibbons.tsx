import { useState } from "react";

import BookmarkPanel from "@/components/quran/sheets/BookmarkPanel";
import { QURAN_THEME_COLORS, quranBodyInk } from "@/constants/Quran";
import type { BookmarkColor, QuranThemeType } from "@/enums/quran";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { RIBBON_PICK, ribbonPick } from "@/utils/ribbonPick";
import type { AyahRef } from "@/utils/mushafAddress";

type Props = {
  target: AyahRef;
  quranTheme: QuranThemeType;
  // The page the page reader stores with a bookmark, from quran.db.
  storedPage: number;
};

// The four ribbons, wired to the store: set, take off, or move after asking.
const BookmarkRibbons = ({ target, quranTheme, storedPage }: Props) => {
  const bookmarks = useBookmarkStore((s) => s.bookmarks);
  const setBookmark = useBookmarkStore((s) => s.setBookmark);
  const removeBookmark = useBookmarkStore((s) => s.removeBookmark);
  const [confirm, setConfirm] = useState<BookmarkColor | null>(null);
  const chrome = QURAN_THEME_COLORS[quranTheme];

  const set = (color: BookmarkColor) => setBookmark(target.surah, target.ayah, storedPage, color);
  const pick = (color: BookmarkColor) => {
    const choice = ribbonPick(bookmarks, color, target);
    if (choice === RIBBON_PICK.REMOVE) removeBookmark(target.surah, target.ayah);
    else if (choice === RIBBON_PICK.ASK_MOVE) setConfirm(color);
    else set(color);
  };

  return (
    <BookmarkPanel
      chrome={chrome}
      quranTheme={quranTheme}
      ink={quranBodyInk(quranTheme)}
      bookmarks={bookmarks}
      target={target}
      confirm={confirm}
      onPick={pick}
      onConfirmMove={() => {
        if (confirm) set(confirm);
        setConfirm(null);
      }}
      onCancelMove={() => setConfirm(null)}
    />
  );
};

export default BookmarkRibbons;
