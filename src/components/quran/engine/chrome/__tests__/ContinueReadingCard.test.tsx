import { screen, userEvent } from "@testing-library/react-native";

import ContinueReadingCard from "@/components/quran/engine/chrome/ContinueReadingCard";
import { MushafVersion } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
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
    expect(onOpen).toHaveBeenCalledWith(page);
  });

  it("opens a V1 reader's place at the V1 page that prints it", async () => {
    place(5, 77, MushafVersion.V1);
    const onOpen = jest.fn();
    await renderWithTheme(<ContinueReadingCard onOpen={onOpen} />);

    await userEvent.press(screen.getByRole("button", { name: pillText(5, index.pageOf(5, 77)!) }));
    expect(onOpen).toHaveBeenCalledWith(121);
  });
});
