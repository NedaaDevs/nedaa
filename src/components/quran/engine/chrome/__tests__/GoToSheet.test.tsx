import { fireEvent, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import GoToSheet from "@/components/quran/engine/chrome/GoToSheet";
import { AppMode } from "@/enums/app";
import { QuranTheme, type QuranThemeType } from "@/enums/quran";
import { modalAround } from "@/test-helpers/screenReaderModal";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";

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
    BrowseIndex: ({ onNavigate }: { onNavigate: (page: number) => void }) => (
      <MockPressable accessibilityRole="button" onPress={() => onNavigate(282)}>
        <MockText>juz 15</MockText>
        <MockScheme />
      </MockPressable>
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

    await fireEvent.press(screen.getByText("juz 15"));

    expect(onJump).toHaveBeenCalledWith(282);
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

  it("draws nothing while closed", async () => {
    await renderSheet(false);

    expect(screen.queryByText("juz 15")).toBeNull();
  });

  it("keeps a screen reader inside the index", async () => {
    await renderSheet(true);

    expect(modalAround(screen.getByText("juz 15"))).not.toBeNull();
  });
});
