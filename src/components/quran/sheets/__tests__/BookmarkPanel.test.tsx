import { act, screen } from "@testing-library/react-native";

import BookmarkPanel from "@/components/quran/sheets/BookmarkPanel";
import { BOOKMARK_COLOR_ORDER } from "@/constants/Quran";
import { AppLocale } from "@/enums/app";
import { BookmarkColor } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { renderWithTheme } from "@/test-helpers/theme";
import { formatNumberToLocale } from "@/utils/number";
import { isolateName } from "@/utils/digits";
import { localizedSurahName } from "@/utils/surahName";

const t = i18n.t.bind(i18n);

// The panel as both readers' ayah sheets place it.
const renderPanel = (
  bookmarks: { surah: number; ayah: number; page: number; color: BookmarkColor }[] = []
) =>
  renderWithTheme(
    <BookmarkPanel
      ink="#000000"
      bookmarks={bookmarks}
      target={{ surah: 2, ayah: 255 }}
      onPick={jest.fn()}
    />
  );

// A free ribbon: its own name, then the shipped "free ribbon" as its value.
const freeRibbon = (name: string) =>
  screen.getByRole("button", { name, value: { text: t("quran.bookmark.freeRibbon") } });

beforeEach(() => useBookmarkStore.setState({ bookmarks: [], labels: {} }));
afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

describe("BookmarkPanel", () => {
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

  it("names a ribbon on another ayah by its colour and place; its hint says a pick moves it", async () => {
    await renderPanel([{ surah: 18, ayah: 10, page: 294, color: BookmarkColor.GARNET }]);
    const name = t("quran.bookmark.ribbonElsewhere", {
      name: isolateName(t("quran.bookmark.color.garnet")),
      surah: localizedSurahName(18),
      ayah: "10",
    });
    expect(screen.getByRole("button", { name })).toHaveProp(
      "accessibilityHint",
      t("quran.bookmark.moveHint")
    );
  });

  it("names the ribbon on this ayah as here; its hint says a pick takes it off", async () => {
    await renderPanel([{ surah: 2, ayah: 255, page: 42, color: BookmarkColor.PINE }]);
    const name = t("quran.bookmark.ribbonHere", {
      name: isolateName(t("quran.bookmark.color.pine")),
    });
    expect(screen.getByRole("button", { name, selected: true })).toHaveProp(
      "accessibilityHint",
      t("quran.bookmark.removeHint")
    );
  });

  it("hints that a pick puts a free ribbon on this ayah", async () => {
    await renderPanel();
    expect(freeRibbon(t("quran.bookmark.color.indigo"))).toHaveProp(
      "accessibilityHint",
      t("quran.bookmark.placeHint")
    );
  });

  it("speaks each of the three states in Arabic", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    const ar = i18n.getFixedT(AppLocale.AR);
    await renderPanel([
      { surah: 2, ayah: 255, page: 42, color: BookmarkColor.PINE },
      { surah: 18, ayah: 10, page: 294, color: BookmarkColor.GARNET },
    ]);
    const here = ar("quran.bookmark.ribbonHere", {
      name: isolateName(ar("quran.bookmark.color.pine")),
    });
    const elsewhere = ar("quran.bookmark.ribbonElsewhere", {
      name: isolateName(ar("quran.bookmark.color.garnet")),
      surah: localizedSurahName(18),
      ayah: formatNumberToLocale("10"),
    });
    expect(screen.getByRole("button", { name: here })).toHaveProp(
      "accessibilityHint",
      ar("quran.bookmark.removeHint")
    );
    expect(screen.getByRole("button", { name: elsewhere })).toHaveProp(
      "accessibilityHint",
      ar("quran.bookmark.moveHint")
    );
    expect(
      screen.getByRole("button", {
        name: ar("quran.bookmark.color.indigo"),
        value: { text: ar("quran.bookmark.freeRibbon") },
      })
    ).toBeOnTheScreen();
    // A key missing from ar would fall back to the English text.
    const en = i18n.getFixedT(AppLocale.EN);
    expect(here).not.toBe(
      en("quran.bookmark.ribbonHere", { name: isolateName(ar("quran.bookmark.color.pine")) })
    );
    expect(ar("quran.bookmark.moveHint")).not.toBe(en("quran.bookmark.moveHint"));
  });

  it("holds a Latin ribbon name apart in an Arabic sentence, and leaves the bare name alone", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    const ar = i18n.getFixedT(AppLocale.AR);
    useBookmarkStore.setState({
      labels: { [BookmarkColor.PINE]: "Read 2", [BookmarkColor.INDIGO]: "Juz 3" },
    });
    await renderPanel([{ surah: 2, ayah: 255, page: 42, color: BookmarkColor.PINE }]);
    expect(
      screen.getByRole("button", {
        name: ar("quran.bookmark.ribbonHere", { name: isolateName("Read 2") }),
      })
    ).toBeOnTheScreen();
    expect(
      screen.getByRole("button", {
        name: "Juz 3",
        value: { text: ar("quran.bookmark.freeRibbon") },
      })
    ).toBeOnTheScreen();
  });
});
