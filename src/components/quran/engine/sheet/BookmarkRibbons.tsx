import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import BookmarkPanel from "@/components/quran/sheets/BookmarkPanel";
import { useAfterSheetLayer } from "@/components/ui/actionsheet/cover";
import { quranBodyInk } from "@/constants/Quran";
import type { BookmarkColor, QuranThemeType } from "@/enums/quran";
import { useRibbonName } from "@/hooks/useRibbonName";
import { useBookmarkStore, type BookmarkChange } from "@/stores/quranBookmarks";
import { formatNumberToLocale } from "@/utils/number";
import { RIBBON_PICK, ribbonPick } from "@/utils/ribbonPick";
import type { AyahRef } from "@/utils/mushafAddress";
import { localizedSurahName } from "@/utils/surahName";

type Props = {
  target: AyahRef;
  quranTheme: QuranThemeType;
  // The page the page reader stores with a bookmark, from quran.db.
  storedPage: number;
  // A pick is a finished action, as Repeat and Go to are.
  onDone: () => void;
};

const placeOf = (at: AyahRef) => ({
  surah: localizedSurahName(at.surah),
  ayah: formatNumberToLocale(String(at.ayah)),
});

// Both ayah sheets: one pick sets, moves or takes off a ribbon, with Undo.
const BookmarkRibbons = ({ target, quranTheme, storedPage, onDone }: Props) => {
  const { t } = useTranslation();
  const { nameInSentence } = useRibbonName();
  const bookmarks = useBookmarkStore((s) => s.bookmarks);
  const setBookmark = useBookmarkStore((s) => s.setBookmark);
  const removeBookmark = useBookmarkStore((s) => s.removeBookmark);
  const undo = useBookmarkStore((s) => s.undoBookmarkChange);
  const afterSheet = useAfterSheetLayer();

  // What a pick did, naming any other ribbon it took off this ayah.
  const pickedText = (color: BookmarkColor, change: BookmarkChange) => {
    const here = placeOf(target);
    if (!change.placed) return t("quran.bookmark.removed", here);
    const moved = change.displaced.some((b) => b.color === color);
    const replaced = change.displaced.find((b) => b.color !== color);
    if (!replaced) return t(moved ? "quran.bookmark.moved" : "quran.bookmark.placed", here);
    return t(moved ? "quran.bookmark.movedOver" : "quran.bookmark.placedOver", {
      ...here,
      previous: nameInSentence(replaced.color),
    });
  };

  // Where an undo put ribbons back; the picked colour's own ribbon first.
  const undoneText = (color: BookmarkColor, change: BookmarkChange) => {
    const [first, second] = [...change.displaced].sort(
      (a, b) => Number(b.color === color) - Number(a.color === color)
    );
    if (!first) return t("quran.bookmark.removed", placeOf(target));
    if (!second) return t("quran.bookmark.back", placeOf(first));
    const other = placeOf(second);
    return t("quran.bookmark.bothBack", {
      ...placeOf(first),
      otherSurah: other.surah,
      otherAyah: other.ayah,
    });
  };

  const undoPick = (color: BookmarkColor, change: BookmarkChange) => {
    if (undo(change)) MessageToast.showSuccess(undoneText(color, change));
    else MessageToast.showInfo(t("quran.bookmark.undoStale"));
  };

  const pick = (color: BookmarkColor) => {
    const change =
      ribbonPick(bookmarks, color, target) === RIBBON_PICK.REMOVE
        ? removeBookmark(target.surah, target.ayah)
        : setBookmark(target.surah, target.ayah, storedPage, color);
    onDone();
    // Shown by the host that outlives the sheet, so it arrives and is spoken once.
    afterSheet(() =>
      MessageToast.showSuccess(pickedText(color, change), {
        action: { label: t("athkar.session.undo"), onPress: () => undoPick(color, change) },
      })
    );
  };

  return (
    <BookmarkPanel
      ink={quranBodyInk(quranTheme)}
      bookmarks={bookmarks}
      target={target}
      onPick={pick}
    />
  );
};

export default BookmarkRibbons;
