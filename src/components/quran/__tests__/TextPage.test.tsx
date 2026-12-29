import { act, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo, Platform, ScrollView, StyleSheet } from "react-native";

import { SheetContext } from "@/components/quran/engine/PageTurnContext";
import TextPage from "@/components/quran/TextPage";
import {
  TextRecitationContext,
  type TextRecitation,
} from "@/components/quran/TextRecitationContext";
import { QURAN_THEME_COLORS, SURAH_NAMES, SURAH_NAMES_LATIN } from "@/constants/Quran";
import { AppLocale, PlatformType } from "@/enums/app";
import { QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";
import { textPageHeight } from "@/utils/textLayouts";

const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";
const BODY = "قُلْ هُوَ ٱللَّهُ أَحَدٌ";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
let mockAyahs: { surahNumber: number; ayahNumber: number; text: string }[] = [];
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getAyahsForPage: async () => mockAyahs },
}));
jest.mock("@/hooks/useMutashabihatKeys", () => ({ useMutashabihatKeys: () => new Set() }));
jest.mock("@/components/quran/PageHeader", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ surahName }: { surahName: string }) => <Text>{surahName}</Text>,
  };
});
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/SurahFrame", () => ({ __esModule: true, default: () => null }));

const renderPage = async (
  surahNumber: number,
  text: string,
  recitation: TextRecitation | null = null
) => {
  mockAyahs = [{ surahNumber, ayahNumber: 1, text }];
  await renderWithTheme(
    <TextRecitationContext value={recitation}>
      <TextPage page={604} quranTheme={QuranTheme.LIGHT} width={390} fontSize={24} />
    </TextRecitationContext>
  );
};

const realPlatform = Platform.OS;
afterEach(() => {
  Platform.OS = realPlatform;
});

describe("TextPage", () => {
  it("tells a screen reader its place once it is the page in hand", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockReturnValue();
    mockAyahs = [{ surahNumber: 112, ayahNumber: 1, text: BODY }];
    const page = (current: boolean) => (
      <TextPage
        page={604}
        current={current}
        quranTheme={QuranTheme.LIGHT}
        width={390}
        fontSize={24}
      />
    );
    const view = await renderWithTheme(page(false));
    await screen.findByTestId("surah-flow-112");
    expect(announce).not.toHaveBeenCalled();
    await view.rerender(page(true));
    expect(announce).toHaveBeenCalledTimes(1);
    announce.mockRestore();
  });

  it("goes back to its top once it has slid out of sight", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    mockAyahs = [{ surahNumber: 112, ayahNumber: 1, text: BODY }];
    const at = (position: number) => (
      <SheetContext value={{ unit: 604, position: { get: () => position } as never }}>
        <TextPage page={604} quranTheme={QuranTheme.LIGHT} width={390} fontSize={24} />
      </SheetContext>
    );
    const view = await renderWithTheme(at(604));
    await screen.findByTestId("surah-flow-112");
    await view.rerender(at(603.5));
    expect(scrollTo).not.toHaveBeenCalled();
    await view.rerender(at(603));
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    scrollTo.mockRestore();
  });

  it("names its surah in the app's language after a switch", async () => {
    const language = i18n.language;
    await act(async () => void (await i18n.changeLanguage(AppLocale.EN)));
    await renderPage(112, BODY);
    expect(await screen.findByText(SURAH_NAMES_LATIN[112])).toBeOnTheScreen();
    await act(async () => void (await i18n.changeLanguage(AppLocale.AR)));
    expect(await screen.findByText(SURAH_NAMES[112])).toBeOnTheScreen();
    await act(async () => void (await i18n.changeLanguage(language)));
  });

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

  it("holds its estimated height in a list until its verses load", async () => {
    mockAyahs = [];
    await renderWithTheme(
      <TextPage page={5} width={390} quranTheme={QuranTheme.LIGHT} fontSize={24} flow />
    );
    expect(StyleSheet.flatten(screen.getByTestId("text-page-5").props.style).minHeight).toBe(
      textPageHeight({ size: 24, width: 390 })
    );
  });

  describe("on a long press", () => {
    const { highlightColor } = QURAN_THEME_COLORS[QuranTheme.LIGHT];
    const pressVerse = async (onAyahLongPress?: () => void) => {
      mockAyahs = [{ surahNumber: 112, ayahNumber: 1, text: BODY }];
      await renderWithTheme(
        <TextPage
          page={604}
          quranTheme={QuranTheme.LIGHT}
          width={390}
          fontSize={24}
          onAyahLongPress={onAyahLongPress}
        />
      );
      const verse = await screen.findByText(new RegExp(BODY));
      await userEvent.longPress(verse);
      return StyleSheet.flatten(screen.getByText(new RegExp(BODY)).props.style)?.backgroundColor;
    };

    it("marks the verse where the press opens something", async () => {
      expect(await pressVerse(jest.fn())).toBe(highlightColor);
    });

    it("marks nothing where the press opens nothing", async () => {
      expect(await pressVerse()).toBeUndefined();
    });
  });

  describe("with a recitation given", () => {
    const { highlightColor, markerColor } = QURAN_THEME_COLORS[QuranTheme.LIGHT];
    const ayah = { surah: 112, ayah: 1 };
    const styleOf = async (text: RegExp | string) =>
      StyleSheet.flatten((await screen.findByText(text)).props.style);

    it("bands the recited ayah", async () => {
      await renderPage(112, BODY, { ayah, word: null, follows: true });
      expect(await styleOf(new RegExp(BODY))).toMatchObject({ backgroundColor: highlightColor });
    });

    it("bands no other ayah", async () => {
      const other = { surah: 112, ayah: 2 };
      await renderPage(112, BODY, { ayah: other, word: null, follows: true });
      expect((await styleOf(new RegExp(BODY)))?.backgroundColor).toBeUndefined();
    });

    it("tints the recited word alone", async () => {
      await renderPage(112, BODY, { ayah, word: { ayah, index: 2 }, follows: true });
      expect(await styleOf(BODY.split(" ")[1])).toMatchObject({ color: markerColor });
    });
  });
});
