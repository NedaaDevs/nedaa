import { act, screen, userEvent } from "@testing-library/react-native";

import ContinueReadingCard from "@/components/quran/engine/chrome/ContinueReadingCard";
import { MushafVersion } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { getEnginePageIndex, pageIndexOf } from "@/test-helpers/engineAtlasMock";
import { engineOpensAt, storedPageFor } from "@/utils/mushafAddress";
import { renderWithTheme } from "@/test-helpers/theme";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

let mockMushaf: EngineMushaf;
let mockNotify = () => {};
jest.mock("@/services/quran-engine/engineAtlas", () => {
  const actual = jest.requireActual("@/test-helpers/engineAtlasMock");
  return { ...actual, getEnginePageIndex: () => actual.pageIndexOf(mockMushaf) };
});
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    subscribe: (listener: () => void) => {
      mockNotify = listener;
      return () => {};
    },
  },
}));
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
  mockMushaf = EngineMushaf.MADINAH_1441;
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

  it("names the page of the mushaf in use when it changes", async () => {
    const before = pageIndexOf(EngineMushaf.MADINAH_1441);
    const after = pageIndexOf(EngineMushaf.MADINAH_1405);
    // Page 145 opens with an ayah the 1405 print sets at the foot of 144.
    const { surah, ayah } = before.firstAyahOn(145)!;
    expect(after.pageOf(surah, ayah)).toBe(144);
    place(surah, ayah, MushafVersion.V4);
    await renderWithTheme(<ContinueReadingCard onOpen={jest.fn()} />);
    expect(screen.getByRole("button", { name: pillText(surah, 145) })).toBeOnTheScreen();

    await act(async () => {
      mockMushaf = EngineMushaf.MADINAH_1405;
      mockNotify();
    });
    expect(screen.getByRole("button", { name: pillText(surah, 144) })).toBeOnTheScreen();
  });
});
