import { screen, userEvent } from "@testing-library/react-native";

import ContinueReadingCard from "@/components/quran/engine/chrome/ContinueReadingCard";
import { MushafVersion } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { engineOpensAt, storedPageFor } from "@/utils/mushafAddress";
import { renderWithTheme } from "@/test-helpers/theme";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

const index = getEnginePageIndex();

const pillText = (surah: number, page: number) =>
  i18n.t("quran.continue.pill", {
    surah: localizedSurahName(surah),
    page: formatNumberToLocale(String(page)),
  });

const place = (surah: number, ayah: number, version: MushafVersion) => {
  useQuranReaderStore.setState({ lastRead: { surah, ayah } });
  useQuranStore.setState({ currentVersion: version });
};

beforeEach(() => {
  useQuranReaderStore.setState({ lastRead: null });
});

describe("ContinueReadingCard", () => {
  it("shows nothing before a place is saved", async () => {
    await renderWithTheme(<ContinueReadingCard onOpen={jest.fn()} />);
    expect(screen.queryByText(i18n.t("quran.continue.title"))).toBeNull();
  });

  it("names the saved surah and engine page, and opens there", async () => {
    place(18, 1, MushafVersion.V2);
    const onOpen = jest.fn();
    await renderWithTheme(<ContinueReadingCard onOpen={onOpen} />);
    const page = index.pageOf(18, 1)!;

    expect(screen.getByText(i18n.t("quran.continue.title"))).toBeOnTheScreen();
    await userEvent.press(screen.getByRole("button", { name: pillText(18, page) }));
    expect(onOpen).toHaveBeenCalledWith(page, page);
  });

  it("opens a V1 reader's place at the V1 page that prints it", async () => {
    place(5, 77, MushafVersion.V1);
    const onOpen = jest.fn();
    await renderWithTheme(<ContinueReadingCard onOpen={onOpen} />);

    await userEvent.press(screen.getByRole("button", { name: pillText(5, index.pageOf(5, 77)!) }));
    expect(onOpen).toHaveBeenCalledWith(121, 120);
  });

  // V1 page 585 prints the tops of engine pages 585 and 586.
  it.each([585, 586])("reopens engine page %i of V1 page 585 from the drawer", async (page) => {
    expect(storedPageFor(index, page, MushafVersion.V1)).toBe(585);
    const top = index.firstAyahOn(page)!;
    place(top.surah, top.ayah, MushafVersion.V1);
    // The drawer's card stores the pair as the drawer's navigate does.
    const open = (stored: number, enginePage: number) =>
      useQuranStore.getState().setCurrentPage(stored, enginePage);
    await renderWithTheme(<ContinueReadingCard onOpen={open} />);

    await userEvent.press(screen.getByRole("button", { name: pillText(top.surah, page) }));
    const s = useQuranStore.getState();
    expect(s.currentPage).toBe(585);
    expect(engineOpensAt(index, s.currentPage, s.currentVersion, s.enginePlace)).toBe(page);
  });
});
