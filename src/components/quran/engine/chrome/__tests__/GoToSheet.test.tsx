import { screen, userEvent } from "@testing-library/react-native";
import type { ReactNode } from "react";

import GoToSheet from "@/components/quran/engine/chrome/GoToSheet";
import { AppMode } from "@/enums/app";
import { MushafVersion, QuranTheme, type QuranThemeType } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { modalAround } from "@/test-helpers/screenReaderModal";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({
    open,
    modal,
    children,
  }: {
    open?: boolean;
    modal?: boolean;
    children: ReactNode;
  }) => {
    const { View: MockView } = jest.requireActual("react-native");
    return open === false ? null : <MockView accessibilityViewIsModal={modal}>{children}</MockView>;
  },
}));
jest.mock("@/app/quran-browse", () => {
  const { Pressable: MockPressable, Text: MockText } = jest.requireActual("react-native");
  const { useThemeName } = jest.requireActual("tamagui");
  // Names the scheme it is drawn in.
  const MockScheme = () => <MockText testID="index-scheme">{useThemeName()}</MockText>;
  return {
    BrowseIndex: ({
      onNavigate,
      header,
    }: {
      onNavigate: (page: number) => void;
      header?: ReactNode;
    }) => (
      <>
        {header}
        <MockPressable accessibilityRole="button" onPress={() => onNavigate(282)}>
          <MockText>juz 15</MockText>
          <MockScheme />
        </MockPressable>
      </>
    ),
  };
});

const renderSheet = (open: boolean, onJump = jest.fn(), onClose = jest.fn()) =>
  renderWithTheme(
    <GoToSheet open={open} quranTheme={QuranTheme.LIGHT} onJump={onJump} onClose={onClose} />
  );

describe("GoToSheet", () => {
  it("jumps to the chosen place's page and closes", async () => {
    const onJump = jest.fn();
    const onClose = jest.fn();
    await renderSheet(true, onJump, onClose);

    await userEvent.press(screen.getByRole("button", { name: /juz 15/ }));

    expect(onJump).toHaveBeenCalledWith(282, undefined);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The phone's scheme against the page's colour: the index follows the page.
  it.each<[TestTheme, QuranThemeType, TestTheme]>([
    [AppMode.DARK, QuranTheme.SEPIA, AppMode.LIGHT],
    [AppMode.LIGHT, QuranTheme.NEDAA_DARK, AppMode.DARK],
  ])("on a %s phone with %s paper reads in the %s scheme", async (phone, quranTheme, expected) => {
    await renderWithTheme(
      <GoToSheet open quranTheme={quranTheme} onJump={jest.fn()} onClose={jest.fn()} />,
      { theme: phone }
    );

    expect(screen.getByTestId("index-scheme")).toHaveTextContent(expected);
  });

  // V1 page 121 opens on engine page 120; 5:80 is printed on 121.
  it("opens the saved place on the engine page that prints it", async () => {
    useQuranReaderStore.setState({ lastRead: { surah: 5, ayah: 80 } });
    useQuranStore.setState({ currentVersion: MushafVersion.V1 });
    const onJump = jest.fn();
    const onClose = jest.fn();
    try {
      await renderSheet(true, onJump, onClose);
      const name = i18n.t("quran.continue.pill", {
        surah: localizedSurahName(5),
        page: formatNumberToLocale("121"),
      });
      await userEvent.press(screen.getByRole("button", { name }));

      expect(onJump).toHaveBeenCalledWith(121, 121);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      useQuranReaderStore.setState({ lastRead: null });
    }
  });

  it("draws nothing while closed", async () => {
    await renderSheet(false);

    expect(screen.queryByText("juz 15")).toBeNull();
  });

  it("keeps a screen reader inside the index", async () => {
    await renderSheet(true);

    expect(modalAround(screen.getByText("juz 15"))).not.toBeNull();
  });
});
