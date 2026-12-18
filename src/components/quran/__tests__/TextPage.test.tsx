import { screen } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

import TextPage from "@/components/quran/TextPage";
import { PlatformType } from "@/enums/app";
import { QuranTheme } from "@/enums/quran";
import { renderWithTheme } from "@/test-helpers/theme";

const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";
const BODY = "قُلْ هُوَ ٱللَّهُ أَحَدٌ";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
let mockAyahs: { surahNumber: number; ayahNumber: number; text: string }[] = [];
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getAyahsForPage: async () => mockAyahs },
}));
jest.mock("@/hooks/useMutashabihatKeys", () => ({ useMutashabihatKeys: () => new Set() }));
jest.mock("@/components/quran/PageHeader", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/SurahFrame", () => ({ __esModule: true, default: () => null }));

const renderPage = async (surahNumber: number, text: string) => {
  mockAyahs = [{ surahNumber, ayahNumber: 1, text }];
  await renderWithTheme(
    <TextPage page={604} quranTheme={QuranTheme.LIGHT} width={390} fontSize={24} />
  );
};

const realPlatform = Platform.OS;
afterEach(() => {
  Platform.OS = realPlatform;
});

describe("TextPage", () => {
  it("draws the basmala once where a surah opens", async () => {
    await renderPage(112, `${BASMALA} ${BODY}`);
    expect(await screen.findByText(new RegExp(BODY))).toBeOnTheScreen();
    expect(screen.queryByText(new RegExp(BASMALA))).toBeNull();
  });

  it("keeps the basmala as Al-Fatiha's first ayah", async () => {
    await renderPage(1, BASMALA);
    expect(await screen.findByText(new RegExp(BASMALA))).toBeOnTheScreen();
  });

  it.each([
    [PlatformType.IOS, { textAlign: "auto", direction: "rtl" }],
    [PlatformType.ANDROID, { textAlign: "justify" }],
  ])("aligns the verses for %s", async (os, style) => {
    Platform.OS = os;
    await renderPage(112, BODY);
    const flow = await screen.findByTestId("surah-flow-112");
    expect(StyleSheet.flatten(flow.props.style)).toMatchObject(style);
  });
});
