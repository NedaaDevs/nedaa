import { screen, userEvent } from "@testing-library/react-native";

import { BookmarksTab } from "@/components/quran/library/BookmarksTab";
import { HighlightsTab } from "@/components/quran/library/HighlightsTab";
import { BookmarkColor, HighlightColor } from "@/enums/quran";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { useHighlightStore } from "@/stores/quranHighlights";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getAyah: async () => ({ text: "" }), getGlyphBounds: async () => [] },
}));

// 5:80: V1 page 121 begins on engine page 120; the engine prints it on 121.
const AT = { surah: 5, ayah: 80, page: 121, createdAt: 1 };

it("opens a bookmark on the engine page that prints its ayah", async () => {
  useBookmarkStore.setState({ bookmarks: [{ ...AT, color: BookmarkColor.GARNET }] });
  const onNavigate = jest.fn();
  await renderWithTheme(<BookmarksTab onNavigate={onNavigate} />);

  await userEvent.setup().press(screen.getByLabelText(/ayah 80$/));

  expect(onNavigate).toHaveBeenCalledWith(121, 121);
});

it("opens a highlight on the engine page that prints its ayah", async () => {
  useHighlightStore.setState({ highlights: [{ ...AT, color: HighlightColor.RED }] });
  const onNavigate = jest.fn();
  await renderWithTheme(<HighlightsTab onNavigate={onNavigate} />);

  await userEvent.setup().press(await screen.findByLabelText("Surah 5, Ayah 80"));

  expect(onNavigate).toHaveBeenCalledWith(121, 121);
});
