import { act, screen } from "@testing-library/react-native";

import BookmarkPanel from "@/components/quran/sheets/BookmarkPanel";
import { BOOKMARK_COLOR_ORDER, QURAN_THEME_COLORS } from "@/constants/Quran";
import { AppLocale } from "@/enums/app";
import { BookmarkColor, QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { renderWithTheme } from "@/test-helpers/theme";
import { localizedSurahName } from "@/utils/surahName";

const t = i18n.t.bind(i18n);

// The panel as both readers' ayah sheets place it.
const renderPanel = (
  bookmarks: { surah: number; ayah: number; page: number; color: BookmarkColor }[] = [],
  confirm: BookmarkColor | null = null
) =>
  renderWithTheme(
    <BookmarkPanel
      chrome={QURAN_THEME_COLORS[QuranTheme.LIGHT]}
      quranTheme={QuranTheme.LIGHT}
      ink="#000000"
      bookmarks={bookmarks}
      target={{ surah: 2, ayah: 255 }}
      confirm={confirm}
      onPick={jest.fn()}
      onConfirmMove={jest.fn()}
      onCancelMove={jest.fn()}
    />
  );

// A free ribbon: its own name, then the shipped "free ribbon" as its value.
const freeRibbon = (name: string) =>
  screen.getByRole("button", { name, value: { text: t("quran.bookmark.freeRibbon") } });

beforeEach(() => useBookmarkStore.setState({ bookmarks: [], labels: {} }));
afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

describe("BookmarkPanel", () => {
  it("labels both buttons of a move with their shipped text", async () => {
    const garnet = { surah: 1, ayah: 1, page: 1, color: BookmarkColor.GARNET };
    await renderPanel([garnet], BookmarkColor.GARNET);
    for (const label of [t("quran.bookmark.moveHere"), t("common.cancel")]) {
      expect(screen.getByRole("button", { name: label })).toHaveProp("accessibilityLabel", label);
    }
  });

  it("names each free ribbon by its colour", async () => {
    await renderPanel();
    for (const color of BOOKMARK_COLOR_ORDER) {
      expect(freeRibbon(t(`quran.bookmark.color.${color}`))).toBeOnTheScreen();
    }
  });

  it("speaks a free ribbon in the reader's language, from shipped strings", async () => {
    await act(() => i18n.changeLanguage(AppLocale.MS));
    await renderPanel();
    expect(
      screen.getByRole("button", { name: "Merah", value: { text: "Reben kosong" } })
    ).toBeOnTheScreen();
  });

  it("names a free ribbon by the name the reader gave it", async () => {
    useBookmarkStore.setState({ labels: { [BookmarkColor.PINE]: "Revision" } });
    await renderPanel();
    expect(freeRibbon("Revision")).toBeOnTheScreen();
  });

  it("names a set ribbon by where it lies", async () => {
    await renderPanel([{ surah: 18, ayah: 10, page: 294, color: BookmarkColor.GARNET }]);
    const at = t("quran.bookmark.ribbonAt", { surah: localizedSurahName(18), ayah: "10" });
    expect(screen.getByRole("button", { name: at })).toBeOnTheScreen();
  });
});
